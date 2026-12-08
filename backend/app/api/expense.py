from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import logging
import re
import secrets
import string

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.models.db_models import (
    Expense,
    ExpenseSplit,
    ExpenseGroup,
    GroupMember,
    SplitType,
    User,
)
from app.models.expense import (
    ExpenseResponse,
    ExpenseUpdate,
    ExpenseGroupCreate,
    GroupExpenseCreate,
    GroupResponse,
    JoinGroupRequest,
    PersonalExpenseCreate,
    SettlementResponse,
    UserSummary,
)
from app.api.auth import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter()


def _unique_invite_code(db: Session) -> str:
    for _ in range(20):
        code = (
            "".join(secrets.choice(string.ascii_uppercase) for _ in range(3))
            + "-"
            + "".join(secrets.choice(string.digits) for _ in range(3))
        )
        if db.scalar(
            select(ExpenseGroup.id).where(ExpenseGroup.invite_code == code)
        ) is None:
            return code
    raise HTTPException(
        status_code=503,
        detail="Could not generate an invite code. Please try again.",
    )


def _cents(amount: Decimal | float) -> int:
    return int(
        (Decimal(str(amount)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    )


def _amount(cents: int) -> float:
    return cents / 100


def _commit(db: Session, message: str) -> None:
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("%s", message)
        raise HTTPException(status_code=500, detail=message) from exc


def _group_response(db: Session, group: ExpenseGroup) -> dict:
    members = db.scalars(
        select(GroupMember)
        .options(selectinload(GroupMember.user))
        .where(GroupMember.group_id == group.id)
        .where(GroupMember.user.has(User.password_hash != ""))
        .order_by(GroupMember.user_id)
    )
    return {
        "id": group.id,
        "name": group.name,
        "invite_code": group.invite_code,
        "created_at": group.created_at,
        "members": [
            {"id": member.user.id, "name": member.user.name}
            for member in members
        ],
    }


def _expense_response(expense: Expense) -> dict:
    return {
        "id": expense.id,
        "user_id": expense.user_id,
        "group_id": expense.group_id,
        "paid_by": expense.paid_by,
        "amount": expense.amount,
        "description": expense.description,
        "split_type": expense.split_type,
        "created_at": expense.created_at,
        "updated_at": expense.updated_at,
        "splits": [
            {"user_id": split.user_id, "amount_owed": split.amount_owed}
            for split in expense.splits
        ],
    }


def _require_group_member(db: Session, group_id: int, user_id: str) -> ExpenseGroup:
    group = db.get(ExpenseGroup, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Group not found.")
    membership = db.scalar(
        select(GroupMember.id).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )
    if membership is None:
        raise HTTPException(status_code=403, detail="You are not a member of this group.")
    return group


def _equal_splits(total_cents: int, user_ids: list[str]) -> dict[str, int]:
    if not user_ids:
        raise HTTPException(status_code=422, detail="At least one split member is required.")
    ordered_users = sorted(user_ids)
    base, remainder = divmod(total_cents, len(ordered_users))
    return {
        user_id: base + (1 if index < remainder else 0)
        for index, user_id in enumerate(ordered_users)
    }


def _scaled_splits(total_cents: int, splits: list[ExpenseSplit]) -> dict[str, int]:
    previous = {split.user_id: _cents(split.amount_owed) for split in splits}
    previous_total = sum(previous.values())
    if previous_total <= 0:
        return _equal_splits(total_cents, list(previous))

    bases: dict[str, int] = {}
    remainders: list[tuple[int, str]] = []
    for user_id, old_cents in previous.items():
        numerator = total_cents * old_cents
        bases[user_id], remainder = divmod(numerator, previous_total)
        remainders.append((remainder, user_id))

    cents_left = total_cents - sum(bases.values())
    for _, user_id in sorted(remainders, key=lambda item: (-item[0], item[1]))[:cents_left]:
        bases[user_id] += 1
    return bases


def _replace_splits(db: Session, expense: Expense, amounts: dict[str, int]) -> None:
    existing = {split.user_id: split for split in expense.splits}
    for user_id, split in existing.items():
        if user_id in amounts:
            split.amount_owed = _amount(amounts[user_id])
        else:
            db.delete(split)
    for user_id, amount_cents in amounts.items():
        if user_id not in existing:
            expense.splits.append(
                ExpenseSplit(
                    user_id=user_id,
                    amount_owed=_amount(amount_cents),
                )
            )


@router.post("/expenses/groups", response_model=GroupResponse, status_code=201)
def create_group(
    request: ExpenseGroupCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if not request.name.strip():
        raise HTTPException(status_code=422, detail="A group name is required.")
    for _ in range(5):
        group = ExpenseGroup(
            name=request.name.strip(),
            created_by=current_user.id,
            invite_code=_unique_invite_code(db),
        )
        group.members.append(GroupMember(user_id=current_user.id))
        db.add(group)
        try:
            db.commit()
            db.refresh(group)
            break
        except IntegrityError:
            db.rollback()
    else:
        raise HTTPException(
            status_code=503,
            detail="Could not reserve a unique invite code. Please try again.",
        )

    return _group_response(db, group)


@router.post("/expenses/groups/join", response_model=GroupResponse)
def join_expense_group(
    request: JoinGroupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    invite_code = request.invite_code.strip().upper()
    if not re.fullmatch(r"[A-Z]{3}-[0-9]{3}", invite_code):
        raise HTTPException(status_code=422, detail="Invite codes must look like ABC-123.")
    group = db.scalar(
        select(ExpenseGroup).where(ExpenseGroup.invite_code == invite_code)
    )
    if group is None:
        raise HTTPException(status_code=404, detail="Invite code not found.")

    already_member = db.scalar(
        select(GroupMember.id).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == current_user.id,
        )
    )
    if already_member is None:
        db.add(GroupMember(group_id=group.id, user_id=current_user.id))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            already_member = db.scalar(
                select(GroupMember.id).where(
                    GroupMember.group_id == group.id,
                    GroupMember.user_id == current_user.id,
                )
            )
            if already_member is None:
                raise HTTPException(
                    status_code=409,
                    detail="Could not join the expense group.",
                )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.exception("Could not join expense group %s", group.id)
            raise HTTPException(
                status_code=500,
                detail="Could not join the expense group.",
            ) from exc
        db.refresh(group)
    return _group_response(db, group)


@router.get("/expenses/groups", response_model=list[GroupResponse])
def list_groups(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    groups = db.scalars(
        select(ExpenseGroup)
        .join(GroupMember)
        .where(GroupMember.user_id == current_user.id)
        .order_by(ExpenseGroup.created_at.desc())
    )
    return [_group_response(db, group) for group in groups]


@router.get("/expenses/groups/{group_id}", response_model=GroupResponse)
def get_group(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    group = _require_group_member(db, group_id, current_user.id)
    return _group_response(db, group)


@router.get(
    "/expenses/groups/{group_id}/members",
    response_model=list[UserSummary],
)
def list_group_members(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, str]]:
    group = _require_group_member(db, group_id, current_user.id)
    return _group_response(db, group)["members"]


@router.post(
    "/expenses/groups/{group_id}/expenses",
    response_model=ExpenseResponse,
    status_code=201,
)
def create_group_expense(
    group_id: int,
    request: GroupExpenseCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    group = _require_group_member(db, group_id, current_user.id)
    member_ids = list(
        db.scalars(
            select(GroupMember.user_id).where(GroupMember.group_id == group_id)
        )
    )
    paid_by = request.paid_by or current_user.id
    if paid_by not in member_ids:
        raise HTTPException(status_code=422, detail="The payer must be a group member.")

    total_cents = _cents(request.amount)
    if total_cents <= 0:
        raise HTTPException(status_code=422, detail="The amount must be at least one cent.")
    if not request.description.strip():
        raise HTTPException(status_code=422, detail="A description is required.")

    split_member_ids = (
        request.split_member_ids
        if request.split_member_ids is not None
        else member_ids
    )
    if (
        not split_member_ids
        or len(split_member_ids) != len(set(split_member_ids))
        or any(member_id not in member_ids for member_id in split_member_ids)
    ):
        raise HTTPException(
            status_code=422,
            detail="Split participants must be unique members of this group.",
        )

    if request.split_type == SplitType.EQUAL:
        split_amounts = _equal_splits(total_cents, split_member_ids)
    else:
        split_amounts = {}
        for split in request.splits:
            if split.user_id not in split_member_ids:
                raise HTTPException(
                    status_code=422,
                    detail="Every split participant must be a group member.",
                )
            if split.user_id in split_amounts:
                raise HTTPException(
                    status_code=422,
                    detail="A member can only appear once in the split.",
                )
            split_amounts[split.user_id] = _cents(split.amount_owed)
        if (
            set(split_amounts) != set(split_member_ids)
            or sum(split_amounts.values()) != total_cents
        ):
            raise HTTPException(
                status_code=422,
                detail="Each selected member needs an exact share that sums to the total.",
            )

    now = datetime.utcnow()
    expense = Expense(
        user_id=current_user.id,
        group_id=group.id,
        paid_by=paid_by,
        amount=_amount(total_cents),
        description=request.description.strip(),
        split_type=request.split_type,
        created_at=now,
        updated_at=now,
    )
    expense.splits = [
        ExpenseSplit(user_id=user_id, amount_owed=_amount(cents))
        for user_id, cents in split_amounts.items()
    ]
    db.add(expense)
    _commit(db, "Could not save the group expense.")
    return _expense_response(expense)


@router.get("/expenses/groups/{group_id}/expenses", response_model=list[ExpenseResponse])
def list_group_expenses(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    _require_group_member(db, group_id, current_user.id)
    expenses = db.scalars(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.group_id == group_id)
        .order_by(Expense.created_at.desc())
    )
    return [_expense_response(expense) for expense in expenses]


@router.get(
    "/expenses/groups/{group_id}/settlements",
    response_model=list[SettlementResponse],
)
def get_group_settlements(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    _require_group_member(db, group_id, current_user.id)
    members = list(
        db.scalars(
            select(GroupMember)
            .options(selectinload(GroupMember.user))
            .where(GroupMember.group_id == group_id)
            .where(GroupMember.user.has(User.password_hash != ""))
        )
    )
    balances = {member.user_id: 0 for member in members}
    names = {member.user_id: member.user.name for member in members}
    expenses = db.scalars(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.group_id == group_id)
    )
    for expense in expenses:
        if expense.paid_by not in balances:
            continue
        balances[expense.paid_by] += _cents(expense.amount)
        for split in expense.splits:
            if split.user_id in balances:
                balances[split.user_id] -= _cents(split.amount_owed)

    creditors = [
        [user_id, balance]
        for user_id, balance in sorted(balances.items())
        if balance > 0
    ]
    debtors = [
        [user_id, -balance]
        for user_id, balance in sorted(balances.items())
        if balance < 0
    ]
    creditors.sort(key=lambda item: (-item[1], item[0]))
    debtors.sort(key=lambda item: (-item[1], item[0]))

    settlements = []
    creditor_index = 0
    debtor_index = 0
    while creditor_index < len(creditors) and debtor_index < len(debtors):
        creditor_id, credit = creditors[creditor_index]
        debtor_id, debt = debtors[debtor_index]
        transfer = min(credit, debt)
        settlements.append(
            {
                "from_user_id": debtor_id,
                "from_name": names[debtor_id],
                "to_user_id": creditor_id,
                "to_name": names[creditor_id],
                "amount": _amount(transfer),
            }
        )
        creditors[creditor_index][1] -= transfer
        debtors[debtor_index][1] -= transfer
        if creditors[creditor_index][1] == 0:
            creditor_index += 1
        if debtors[debtor_index][1] == 0:
            debtor_index += 1
    return settlements


@router.post("/expenses/", response_model=ExpenseResponse, status_code=201)
def create_personal_expense(
    request: PersonalExpenseCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    total_cents = _cents(request.amount)
    if total_cents <= 0:
        raise HTTPException(status_code=422, detail="The amount must be at least one cent.")
    if not request.description.strip():
        raise HTTPException(status_code=422, detail="A description is required.")
    now = datetime.utcnow()
    expense = Expense(
        user_id=current_user.id,
        paid_by=current_user.id,
        amount=_amount(total_cents),
        description=request.description.strip(),
        split_type=SplitType.EXACT,
        created_at=now,
        updated_at=now,
    )
    expense.splits = [
        ExpenseSplit(user_id=current_user.id, amount_owed=_amount(total_cents))
    ]
    db.add(expense)
    _commit(db, "Could not save the personal expense.")
    return _expense_response(expense)


@router.get("/expenses/", response_model=list[ExpenseResponse])
def list_personal_expenses(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    expenses = db.scalars(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.user_id == current_user.id, Expense.group_id.is_(None))
        .order_by(Expense.created_at.desc())
    )
    return [_expense_response(expense) for expense in expenses]


@router.put("/expenses/{expense_id}", response_model=ExpenseResponse)
def update_expense(
    expense_id: int,
    request: ExpenseUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    expense = db.scalar(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.id == expense_id)
    )
    if expense is None:
        raise HTTPException(status_code=404, detail="Expense not found.")
    if expense.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You cannot edit this expense.")
    if not request.description.strip():
        raise HTTPException(status_code=422, detail="A description is required.")

    total_cents = _cents(request.amount)
    if total_cents <= 0:
        raise HTTPException(status_code=422, detail="The amount must be at least one cent.")
    if total_cents != _cents(expense.amount):
        if expense.split_type == SplitType.EQUAL:
            amounts = _equal_splits(
                total_cents,
                [split.user_id for split in expense.splits],
            )
        else:
            amounts = _scaled_splits(total_cents, expense.splits)
        _replace_splits(db, expense, amounts)

    expense.amount = _amount(total_cents)
    expense.description = request.description.strip()
    expense.updated_at = datetime.utcnow()
    _commit(db, "Could not update the expense.")
    return _expense_response(expense)
