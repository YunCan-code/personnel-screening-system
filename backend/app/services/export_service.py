from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook

from app.models import RecommendationRecord
from app.schemas.recommendation import CandidateSummary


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
    "职业素养定性评价",
    "职业素养定量评价",
    "专业能力定性评价",
    "专业能力定量评价",
    "创新能力定性评价",
    "创新能力定量评价",
    "管理能力定性评价",
    "管理能力定量评价",
    "职称技能定性评价",
    "职称技能定量评价",
    "岗位经历定性评价",
    "岗位经历定量评价",
    "记录人",
    "记录时间",
    "备注",
    "疑似重复",
    "创建时间",
]

CANDIDATE_SUMMARY_EXPORT_HEADERS = [
    "被推荐人",
    "被推荐人单位与职务",
    "同名待核实",
    "该姓名关联的单位与职务",
    "储备类别",
    "推荐人数",
    "推荐人名单",
    "职业素养定性已评人数",
    "职业素养定性明细",
    "职业素养定量平均分",
    "职业素养定量明细",
    "专业能力定性已评人数",
    "专业能力定性明细",
    "专业能力定量平均分",
    "专业能力定量明细",
    "创新能力定性已评人数",
    "创新能力定性明细",
    "创新能力定量平均分",
    "创新能力定量明细",
    "管理能力定性已评人数",
    "管理能力定性明细",
    "管理能力定量平均分",
    "管理能力定量明细",
    "职称技能定性已评人数",
    "职称技能定性明细",
    "职称技能定量平均分",
    "职称技能定量明细",
    "岗位经历定性已评人数",
    "岗位经历定性明细",
    "岗位经历定量平均分",
    "岗位经历定量明细",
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
                record.prof_qual,
                record.prof_quant,
                record.comp_qual,
                record.comp_quant,
                record.innov_qual,
                record.innov_quant,
                record.manage_qual,
                record.manage_quant,
                record.title_qual,
                record.title_quant,
                record.exp_qual,
                record.exp_quant,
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


def _qualitative_details_text(items: list) -> str:
    return "\n".join(f"{item.recommender_name}（{item.recommender_org_title}）：{item.text}" for item in items)


def _quantitative_details_text(items: list) -> str:
    return "\n".join(f"{item.recommender_name}（{item.recommender_org_title}）：{item.score}" for item in items)


def build_candidate_summary_export_workbook(items: list[CandidateSummary]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "被推荐人汇总"
    worksheet.append(CANDIDATE_SUMMARY_EXPORT_HEADERS)

    for item in items:
        worksheet.append(
            [
                item.candidate_name,
                item.candidate_org_title,
                "是" if item.same_name_conflict else "否",
                "\n".join(item.same_name_org_titles),
                "；".join(item.reserve_categories),
                item.recommender_count,
                "\n".join(f"{recommender.name}（{recommender.org_title}）" for recommender in item.recommenders),
                item.prof.qualitative.filled_count,
                _qualitative_details_text(item.prof.qualitative.items),
                item.prof.quantitative.average,
                _quantitative_details_text(item.prof.quantitative.items),
                item.comp.qualitative.filled_count,
                _qualitative_details_text(item.comp.qualitative.items),
                item.comp.quantitative.average,
                _quantitative_details_text(item.comp.quantitative.items),
                item.innov.qualitative.filled_count,
                _qualitative_details_text(item.innov.qualitative.items),
                item.innov.quantitative.average,
                _quantitative_details_text(item.innov.quantitative.items),
                item.manage.qualitative.filled_count,
                _qualitative_details_text(item.manage.qualitative.items),
                item.manage.quantitative.average,
                _quantitative_details_text(item.manage.quantitative.items),
                item.title.qualitative.filled_count,
                _qualitative_details_text(item.title.qualitative.items),
                item.title.quantitative.average,
                _quantitative_details_text(item.title.quantitative.items),
                item.exp.qualitative.filled_count,
                _qualitative_details_text(item.exp.qualitative.items),
                item.exp.quantitative.average,
                _quantitative_details_text(item.exp.quantitative.items),
            ]
        )

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
