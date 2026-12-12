from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import NotificationModel
from app.schemas.irrigation import NotificationResponseSchema

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def _serialize(item: NotificationModel) -> NotificationResponseSchema:
    return NotificationResponseSchema(
        id=item.id,
        fieldId=item.field_id,
        advisoryId=item.advisory_id,
        statusLevel=item.status_level or "Attention",
        title=item.title,
        message=item.message,
        timestamp=item.timestamp_label,
        category=item.category,
        isDemoData=bool(item.is_demo_data),
        dataSource=item.data_source or "",
        smsStatus=item.sms_status or "NOT_CONFIGURED",
        read=item.read,
        createdAt=item.created_at.isoformat() if item.created_at else None,
    )


@router.get("", response_model=List[NotificationResponseSchema])
def list_notifications(
    field_id: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    unread_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> List[NotificationResponseSchema]:
    query = db.query(NotificationModel)
    if field_id:
        query = query.filter(NotificationModel.field_id == field_id)
    if category:
        query = query.filter(NotificationModel.category == category)
    if unread_only:
        query = query.filter(NotificationModel.read.is_(False))
    items = query.order_by(NotificationModel.created_at.desc()).all()
    return [_serialize(i) for i in items]


@router.post("/{notification_id}/read", response_model=NotificationResponseSchema)
def mark_notification_read(
    notification_id: str, db: Session = Depends(get_db)
) -> NotificationResponseSchema:
    item = db.get(NotificationModel, notification_id)
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Notification '{notification_id}' not found.",
        )
    item.read = True
    db.commit()
    db.refresh(item)
    return _serialize(item)


@router.post("/read-all", response_model=List[NotificationResponseSchema])
def mark_all_notifications_read(
    field_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> List[NotificationResponseSchema]:
    query = db.query(NotificationModel)
    if field_id:
        query = query.filter(NotificationModel.field_id == field_id)
    items = query.all()
    for item in items:
        item.read = True
    db.commit()
    return [_serialize(i) for i in items]
