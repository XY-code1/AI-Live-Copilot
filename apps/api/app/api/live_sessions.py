from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_serializer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, get_auth_context
from app.crud.script import get_script
from app.db.session import get_db
from app.models.live_session import LiveSession
from app.models.product import Product
from app.schemas.script import ScriptOut

router = APIRouter(prefix="/live-sessions", tags=["live preparation"])


class SessionCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=120)
    starts_at: AwareDatetime


class Binding(BaseModel):
    product_id: UUID | None = None
    script_id: UUID | None = None


class Confirmation(BaseModel):
    script_id: UUID


class SessionOut(Binding):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    starts_at: datetime
    confirmed_script_id: UUID | None

    @field_serializer("starts_at")
    def serialize_time(self, value: datetime) -> str:
        return (value if value.tzinfo else value.replace(tzinfo=UTC)).isoformat()


def scoped(auth: AuthContext):
    return select(LiveSession).where(LiveSession.workspace_id == auth.workspace_id)


def find(db: Session, auth: AuthContext, session_id: UUID, *, lock: bool = False):
    query = scoped(auth).where(LiveSession.id == session_id)
    row = db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise HTTPException(404, "直播场次不存在")
    return row


@router.get("/next", response_model=SessionOut | None)
def next_session(db: Session = Depends(get_db), auth: AuthContext = Depends(get_auth_context)):
    return db.scalar(
        scoped(auth)
        .where(LiveSession.starts_at >= datetime.now(UTC))
        .order_by(LiveSession.starts_at, LiveSession.id)
        .limit(1)
    )


@router.post("", status_code=201, response_model=SessionOut)
def create(
    payload: SessionCreate,
    db: Session = Depends(get_db),
    auth: AuthContext = Depends(get_auth_context),
):
    row = LiveSession(
        workspace_id=auth.workspace_id,
        title=payload.title,
        starts_at=payload.starts_at.astimezone(UTC),
    )
    db.add(row)
    db.commit()
    return row


@router.get("/{session_id}", response_model=SessionOut)
def detail(
    session_id: UUID, db: Session = Depends(get_db), auth: AuthContext = Depends(get_auth_context)
):
    return find(db, auth, session_id)


@router.put("/{session_id}/binding", response_model=SessionOut)
def bind(
    session_id: UUID,
    payload: Binding,
    db: Session = Depends(get_db),
    auth: AuthContext = Depends(get_auth_context),
):
    row = find(db, auth, session_id, lock=True)
    if payload.product_id is not None and not db.scalar(
        select(Product.id).where(
            Product.id == payload.product_id, Product.workspace_id == auth.workspace_id
        )
    ):
        raise HTTPException(404, "商品不存在")
    if payload.script_id is not None:
        script = get_script(db, payload.script_id, auth.workspace_id)
        if script is None or script.product_id != payload.product_id:
            raise HTTPException(404, "该商品没有此话术版本")
    if (row.product_id, row.script_id) != (payload.product_id, payload.script_id):
        row.confirmed_script_id = None
        row.product_id = payload.product_id
        row.script_id = payload.script_id
    db.commit()
    return row


@router.post("/{session_id}/confirm", response_model=SessionOut)
def confirm(
    session_id: UUID,
    payload: Confirmation,
    db: Session = Depends(get_db),
    auth: AuthContext = Depends(get_auth_context),
):
    row = find(db, auth, session_id, lock=True)
    if row.script_id != payload.script_id:
        raise HTTPException(409, "绑定的话术版本已改变，请刷新")
    script = get_script(db, payload.script_id, auth.workspace_id)
    if (
        script is None
        or script.verification_status != "pass"
        or not any(s.content.strip() for s in script.sections)
    ):
        raise HTTPException(409, "请先完成当前版本的事实核验并填写话术")
    row.confirmed_script_id = script.id
    db.commit()
    return row


@router.get("/{session_id}/prompter", response_model=ScriptOut)
def prompter(
    session_id: UUID, db: Session = Depends(get_db), auth: AuthContext = Depends(get_auth_context)
):
    row = find(db, auth, session_id)
    if row.confirmed_script_id is None or row.confirmed_script_id != row.script_id:
        raise HTTPException(409, "请先确认本场话术版本")
    script = get_script(db, row.confirmed_script_id, auth.workspace_id)
    if script is None or script.verification_status != "pass":
        raise HTTPException(409, "当前话术已不可用，请返回准备页")
    return script
