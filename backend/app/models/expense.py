from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.db_models import SplitType


class UserSummary(BaseModel):
    id: str
    name: str


class ExpenseGroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class JoinGroupRequest(BaseModel):
    invite_code: str = Field(min_length=7, max_length=7)


class GroupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    invite_code: str
    created_at: datetime
    members: list[UserSummary]


class ExpenseSplitInput(BaseModel):
    user_id: str = Field(min_length=1, max_length=255)
    amount_owed: Decimal = Field(ge=0)


class GroupExpenseCreate(BaseModel):
    paid_by: str | None = None
    amount: Decimal = Field(gt=0)
    description: str = Field(min_length=1, max_length=255)
    split_type: SplitType = SplitType.EQUAL
    split_member_ids: list[str] | None = None
    splits: list[ExpenseSplitInput] = Field(default_factory=list)


class PersonalExpenseCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    description: str = Field(min_length=1, max_length=255)


class ExpenseUpdate(BaseModel):
    amount: Decimal = Field(gt=0)
    description: str = Field(min_length=1, max_length=255)


class ExpenseSplitResponse(BaseModel):
    user_id: str
    amount_owed: float


class ExpenseResponse(BaseModel):
    id: int
    user_id: str
    group_id: int | None
    paid_by: str
    amount: float
    description: str
    split_type: SplitType
    created_at: datetime
    updated_at: datetime
    splits: list[ExpenseSplitResponse]


class SettlementResponse(BaseModel):
    from_user_id: str
    from_name: str
    to_user_id: str
    to_name: str
    amount: float
