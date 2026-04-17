from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import BatchStatus
from app.schemas.upload import UploadBatchDetail, UploadBatchListResponse, UploadBatchSummary, UploadResponse, UploadStatsResponse
from app.services.import_service import get_batch_detail, get_upload_stats, import_excel_file, list_upload_batches

router = APIRouter(prefix="/uploads", tags=["uploads"])


@router.post("", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_excel(
    file: UploadFile = File(...),
    uploader: str | None = Form(default=None),
    db: Session = Depends(get_db),
) -> UploadResponse:
    if not file.filename.lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="仅支持 .xlsx 文件")

    file_bytes = await file.read()
    batch = import_excel_file(db, file_name=file.filename, file_bytes=file_bytes, uploader=uploader)
    duplicate_file = batch.status == BatchStatus.DUPLICATE_FILE

    return UploadResponse(
        batch_id=batch.id,
        status=batch.status.value,
        duplicate_file=duplicate_file,
        duplicate_of_batch_id=batch.duplicate_of_batch_id,
        total_rows=batch.total_rows or 0,
        inserted_rows=batch.inserted_rows or 0,
        exact_duplicate_rows=batch.exact_duplicate_rows or 0,
        suspected_duplicate_rows=batch.suspected_duplicate_rows or 0,
        failed_rows=batch.failed_rows or 0,
        message=(
            "文件已判定为重复上传"
            if duplicate_file
            else "文件上传并分析完成"
        ),
    )


@router.get("/stats/summary", response_model=UploadStatsResponse)
def get_upload_summary(db: Session = Depends(get_db)) -> UploadStatsResponse:
    total_uploaded_files, today_uploaded_files = get_upload_stats(db)
    return UploadStatsResponse(
        total_uploaded_files=total_uploaded_files,
        today_uploaded_files=today_uploaded_files,
    )


@router.get("", response_model=UploadBatchListResponse)
def get_upload_batch_list(
    keyword: str | None = None,
    skip: int = 0,
    limit: int = 10,
    db: Session = Depends(get_db),
) -> UploadBatchListResponse:
    batches, total = list_upload_batches(db, keyword=keyword, skip=skip, limit=limit)
    return UploadBatchListResponse(
        items=[UploadBatchSummary.model_validate(batch) for batch in batches],
        total=total,
    )


@router.get("/{batch_id}", response_model=UploadBatchDetail)
def get_upload_batch(batch_id: int, db: Session = Depends(get_db)) -> UploadBatchDetail:
    batch = get_batch_detail(db, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="批次不存在")
    return UploadBatchDetail.model_validate(batch)


@router.delete("/{batch_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_upload_batch_endpoint(batch_id: int, db: Session = Depends(get_db)):
    from app.services.import_service import delete_upload_batch
    success = delete_upload_batch(db, batch_id)
    if not success:
        raise HTTPException(status_code=404, detail="批次不存在")
    return None
