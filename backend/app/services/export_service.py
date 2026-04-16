from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook

from app.models import RecommendationRecord


EXPORT_HEADERS = [
    "ID",
    "批次ID",
    "Excel行号",
    "序号",
    "推荐人",
    "推荐人单位与职务",
    "储备类别",
    "被推荐人",
    "被推荐人单位与职务",
    "记录人",
    "记录时间",
    "备注",
    "疑似重复",
    "创建时间",
]


def build_export_workbook(records: list[RecommendationRecord]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "推荐基础数据"
    worksheet.append(EXPORT_HEADERS)

    for record in records:
        worksheet.append(
            [
                record.id,
                record.batch_id,
                record.row_number,
                record.sequence_number,
                record.recommender_name,
                record.recommender_org_title,
                record.reserve_category,
                record.candidate_name,
                record.candidate_org_title,
                record.recorder_name,
                record.recorded_at,
                record.remark,
                "是" if record.has_suspected_duplicate else "否",
                record.created_at.strftime("%Y-%m-%d %H:%M:%S"),
            ]
        )

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
