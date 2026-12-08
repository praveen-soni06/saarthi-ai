from collections.abc import Generator
import secrets
import string
import re

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

DATABASE_URL = "sqlite:///./saarthi.db"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_database_tables() -> None:
    from app.models import db_models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_existing_expense_auth_schema()


def _migrate_existing_expense_auth_schema() -> None:
    if engine.dialect.name != "sqlite":
        return

    with engine.begin() as connection:
        inspector = inspect(connection)
        tables = set(inspector.get_table_names())

        if "users" in tables:
            user_columns = {column["name"] for column in inspector.get_columns("users")}
            if "password_hash" not in user_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE users ADD COLUMN password_hash "
                    "VARCHAR(255) NOT NULL DEFAULT ''"
                )
            duplicate_email = connection.execute(
                text(
                    "SELECT lower(email) FROM users WHERE email IS NOT NULL "
                    "GROUP BY lower(email) HAVING COUNT(*) > 1 LIMIT 1"
                )
            ).first()
            if duplicate_email:
                raise RuntimeError(
                    "Cannot add unique user emails while duplicate emails exist."
                )
            connection.exec_driver_sql(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_ci "
                "ON users(lower(email))"
            )

        if "expense_groups" in tables:
            group_columns = {
                column["name"]
                for column in inspector.get_columns("expense_groups")
            }
            if "invite_code" not in group_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE expense_groups ADD COLUMN invite_code VARCHAR(7)"
                )

            used_codes: set[str] = set()
            existing_groups = connection.execute(
                text("SELECT id, invite_code FROM expense_groups ORDER BY id")
            ).all()
            for group_id, current_code in existing_groups:
                if (
                    current_code
                    and re.fullmatch(r"[A-Z]{3}-[0-9]{3}", current_code)
                    and current_code not in used_codes
                ):
                    used_codes.add(current_code)
                    continue
                while True:
                    invite_code = (
                        "".join(
                            secrets.choice(string.ascii_uppercase)
                            for _ in range(3)
                        )
                        + "-"
                        + "".join(secrets.choice(string.digits) for _ in range(3))
                    )
                    if invite_code not in used_codes:
                        break
                connection.execute(
                    text(
                        "UPDATE expense_groups SET invite_code = :invite_code "
                        "WHERE id = :group_id"
                    ),
                    {"invite_code": invite_code, "group_id": group_id},
                )
                used_codes.add(invite_code)
            has_unique_invite_code = any(
                constraint.get("column_names") == ["invite_code"]
                for constraint in inspector.get_unique_constraints("expense_groups")
            ) or any(
                index.get("unique")
                and index.get("column_names") == ["invite_code"]
                for index in inspector.get_indexes("expense_groups")
            )
            if not has_unique_invite_code:
                connection.exec_driver_sql(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_expense_groups_invite_code "
                    "ON expense_groups(invite_code)"
                )

        if "group_members" in tables:
            member_columns = {
                column["name"] for column in inspector.get_columns("group_members")
            }
            if "id" not in member_columns:
                joined_at = (
                    "joined_at"
                    if "joined_at" in member_columns
                    else "CURRENT_TIMESTAMP"
                )
                connection.exec_driver_sql(
                    "CREATE TABLE group_members_replacement ("
                    "id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "
                    "group_id INTEGER NOT NULL, "
                    "user_id VARCHAR(36) NOT NULL, "
                    "joined_at DATETIME NOT NULL, "
                    "CONSTRAINT uq_group_member UNIQUE (group_id, user_id), "
                    "FOREIGN KEY(group_id) REFERENCES expense_groups(id) "
                    "ON DELETE CASCADE, "
                    "FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)"
                )
                connection.exec_driver_sql(
                    "INSERT INTO group_members_replacement "
                    "(group_id, user_id, joined_at) "
                    f"SELECT group_id, user_id, {joined_at} FROM group_members"
                )
                connection.exec_driver_sql("DROP TABLE group_members")
                connection.exec_driver_sql(
                    "ALTER TABLE group_members_replacement RENAME TO group_members"
                )
