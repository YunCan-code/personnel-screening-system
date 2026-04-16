import { DownloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Empty, Input, List, Modal, Popover, Table, Tag, Typography, message } from "antd";
import type { TableColumnsType } from "antd";
import { useEffect, useState, type CSSProperties } from "react";

import {
  buildCandidateSummaryExportUrl,
  confirmCandidateSummarySameName,
  getCandidateSummaries,
  getCandidateSummaryStats,
  updateCandidateSummaryOrgTitle,
} from "../api/client";
import type { AbilitySummary, CandidateSummary, CandidateSummaryStatsResponse } from "../types/api";

interface FilterState {
  candidate_name?: string;
  recommender_name?: string;
}

const PAGE_SIZE = 50;
const ABILITY_GROUPS = [
  { key: "prof", title: "职业素养", className: "ability-group--prof" },
  { key: "comp", title: "专业能力", className: "ability-group--comp" },
  { key: "innov", title: "创新能力", className: "ability-group--innov" },
  { key: "manage", title: "管理能力", className: "ability-group--manage" },
  { key: "title", title: "职称技能", className: "ability-group--title" },
  { key: "exp", title: "岗位经历", className: "ability-group--exp" },
] as const;

type AbilityKey = (typeof ABILITY_GROUPS)[number]["key"];
type ReviewerAccent = {
  soft: string;
  border: string;
  pillBg: string;
  pillText: string;
};

const REVIEWER_ACCENTS: ReviewerAccent[] = [
  { soft: "rgba(226, 241, 235, 0.95)", border: "#5a9b7d", pillBg: "#e1f2ea", pillText: "#1f5f47" },
  { soft: "rgba(235, 240, 252, 0.95)", border: "#6489d8", pillBg: "#e4ecff", pillText: "#274f98" },
  { soft: "rgba(247, 238, 252, 0.95)", border: "#9a6fc4", pillBg: "#f0e4ff", pillText: "#66408a" },
  { soft: "rgba(255, 241, 231, 0.95)", border: "#d58b43", pillBg: "#ffecd9", pillText: "#8a5314" },
  { soft: "rgba(240, 246, 232, 0.95)", border: "#7eab4b", pillBg: "#e9f5da", pillText: "#4d6d24" },
  { soft: "rgba(236, 244, 244, 0.95)", border: "#4d9c9c", pillBg: "#ddf3f3", pillText: "#1d6666" },
];

export default function RecommendationListPage() {
  const [items, setItems] = useState<CandidateSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [filters, setFilters] = useState<FilterState>({});
  const [searchDrafts, setSearchDrafts] = useState<FilterState>({});
  const [stats, setStats] = useState<CandidateSummaryStatsResponse | null>(null);
  const [editingSummary, setEditingSummary] = useState<CandidateSummary | null>(null);
  const [editingOrgTitle, setEditingOrgTitle] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedRecommenders, setSelectedRecommenders] = useState<Record<string, string | undefined>>({});

  async function loadData(nextFilters: FilterState = filters, nextPage: number = currentPage) {
    setLoading(true);
    try {
      const response = await getCandidateSummaries({
        ...nextFilters,
        skip: (nextPage - 1) * PAGE_SIZE,
        limit: PAGE_SIZE,
      });
      setItems(response.items);
      setTotal(response.total);
    } finally {
      setLoading(false);
    }
  }

  async function refreshSummaryData(nextFilters: FilterState = filters, nextPage: number = currentPage) {
    await Promise.all([loadData(nextFilters, nextPage), getCandidateSummaryStats().then(setStats)]);
  }

  useEffect(() => {
    void refreshSummaryData({}, 1);
  }, []);

  function normalizeFilters(nextFilters: FilterState): FilterState {
    return {
      candidate_name: nextFilters.candidate_name?.trim() || undefined,
      recommender_name: nextFilters.recommender_name?.trim() || undefined,
    };
  }

  function applyFilters(patch: Partial<FilterState>) {
    const nextFilters = normalizeFilters({ ...filters, ...patch });
    setCurrentPage(1);
    setFilters(nextFilters);
    setSearchDrafts(nextFilters);
    void loadData(nextFilters, 1);
  }

  function renderSearchableTitle(label: string, key: keyof FilterState, placeholder: string) {
    const currentValue = searchDrafts[key] ?? "";

    return (
      <span className="table-title-with-search">
        <span>{label}</span>
        <Popover
          trigger="click"
          placement="bottomLeft"
          content={
            <div className="table-header-search-popover">
              <Input.Search
                allowClear
                value={currentValue}
                placeholder={placeholder}
                enterButton="查找"
                onChange={(event) => {
                  const value = event.target.value || undefined;
                  setSearchDrafts((previous) => ({ ...previous, [key]: value }));
                }}
                onSearch={(value) => {
                  applyFilters({ [key]: value } as Partial<FilterState>);
                }}
              />
            </div>
          }
        >
          <Button
            type="link"
            size="small"
            icon={<SearchOutlined />}
            className={filters[key] ? "table-title-search-button is-active" : "table-title-search-button"}
          />
        </Popover>
      </span>
    );
  }

  const renderText = (value?: string | null) => value || "-";
  const renderJoinedText = (values: string[], separator = "、") => (values.length ? values.join(separator) : "-");

  function buildSummaryKey(item: CandidateSummary) {
    return `${item.candidate_name}__${item.candidate_org_title}`;
  }

  function buildRecommenderKey(name: string, orgTitle: string) {
    return `${name}__${orgTitle}`;
  }

  function buildRecommenderAccentMap(item: CandidateSummary) {
    const accentMap: Record<string, ReviewerAccent> = {};
    item.recommenders.forEach((recommender, index) => {
      accentMap[buildRecommenderKey(recommender.name, recommender.org_title || "")] =
        REVIEWER_ACCENTS[index % REVIEWER_ACCENTS.length];
    });
    return accentMap;
  }

  function buildReviewerStyle(accent?: ReviewerAccent): CSSProperties {
    if (!accent) {
      return {};
    }

    return {
      "--reviewer-soft": accent.soft,
      "--reviewer-border": accent.border,
      "--reviewer-pill-bg": accent.pillBg,
      "--reviewer-pill-text": accent.pillText,
    } as CSSProperties;
  }

  function renderRecommenders(item: CandidateSummary) {
    if (!item.recommenders.length) {
      return "-";
    }

    const preview = item.recommenders.map((recommender) => recommender.name).join("、");
    return (
      <Popover
        trigger="hover"
        placement="topLeft"
        content={
          <div className="summary-recommenders-popover">
            {item.recommenders.map((recommender) => (
              <div
                key={`${recommender.name}-${recommender.org_title}`}
                className="summary-recommenders-popover__item"
              >
                <Typography.Text strong>{recommender.name}</Typography.Text>
                <Typography.Text type="secondary">{recommender.org_title || "-"}</Typography.Text>
              </div>
            ))}
          </div>
        }
      >
        <span className="summary-ellipsis-text">{preview}</span>
      </Popover>
    );
  }

  function renderQualitativeSummary(ability: AbilitySummary) {
    if (!ability.qualitative.filled_count) {
      return <span className="ability-summary-empty">-</span>;
    }

    return <span className="ability-summary-text">{ability.qualitative.filled_count} 人已评</span>;
  }

  function renderQuantitativeSummary(ability: AbilitySummary) {
    if (ability.quantitative.average === null || ability.quantitative.average === undefined) {
      return <span className="ability-summary-empty">-</span>;
    }

    return (
      <div className="ability-score-summary">
        <span className="ability-score-summary__value">{ability.quantitative.average.toFixed(1)}</span>
        <span className="ability-score-summary__meta">{ability.quantitative.score_count} 人评分</span>
      </div>
    );
  }

  function buildAbilityReviewerRows(ability: AbilitySummary) {
    const rows = new Map<
      string,
      {
        recommenderName: string;
        recommenderOrgTitle: string;
        recommenderKey: string;
        qualitative?: string;
        quantitative?: number;
      }
    >();

    ability.qualitative.items.forEach((detail) => {
      const key = buildRecommenderKey(detail.recommender_name, detail.recommender_org_title || "");
      const current = rows.get(key) || {
        recommenderName: detail.recommender_name,
        recommenderOrgTitle: detail.recommender_org_title,
        recommenderKey: key,
      };
      current.qualitative = detail.text;
      rows.set(key, current);
    });

    ability.quantitative.items.forEach((detail) => {
      const key = buildRecommenderKey(detail.recommender_name, detail.recommender_org_title || "");
      const current = rows.get(key) || {
        recommenderName: detail.recommender_name,
        recommenderOrgTitle: detail.recommender_org_title,
        recommenderKey: key,
      };
      current.quantitative = detail.score;
      rows.set(key, current);
    });

    return Array.from(rows.values());
  }

  function buildAbilityGroup(
    title: string,
    abilityKey: AbilityKey,
    groupClassName: string,
  ) {
    return {
      title,
      onHeaderCell: () => ({ className: `ability-group-header ${groupClassName}` }),
      children: [
        {
          title: "定性汇总",
          key: `${abilityKey}-qualitative`,
          width: 132,
          className: `ability-group-cell ${groupClassName}`,
          onHeaderCell: () => ({ className: `ability-group-subheader ${groupClassName}` }),
          render: (_: unknown, record: CandidateSummary) => renderQualitativeSummary(record[abilityKey]),
        },
        {
          title: "定量平均分",
          key: `${abilityKey}-quantitative`,
          width: 144,
          className: `ability-group-cell ability-group-cell--end ${groupClassName}`,
          onHeaderCell: () => ({ className: `ability-group-subheader ability-group-subheader--end ${groupClassName}` }),
          render: (_: unknown, record: CandidateSummary) => renderQuantitativeSummary(record[abilityKey]),
        },
      ],
    };
  }

  function renderAbilityDetails(
    title: string,
    ability: AbilitySummary,
    groupClassName: string,
    reviewerAccentMap: Record<string, ReviewerAccent>,
    selectedRecommenderKey?: string,
  ) {
    const reviewerRows = buildAbilityReviewerRows(ability);
    const visibleRows = selectedRecommenderKey
      ? reviewerRows.filter((row) => row.recommenderKey === selectedRecommenderKey)
      : reviewerRows;

    return (
      <section className="candidate-summary-detail__section" key={title}>
        <div className="candidate-summary-detail__section-title">
          <Tag bordered={false} className={`candidate-summary-detail__ability-title-tag ${groupClassName}`}>
            {title}
          </Tag>
        </div>
        {visibleRows.length ? (
          <List
            size="small"
            className="candidate-summary-detail__ability-list"
            dataSource={visibleRows}
            renderItem={(detail) => (
              <List.Item
                className="candidate-summary-detail__ability-row"
                style={buildReviewerStyle(reviewerAccentMap[detail.recommenderKey])}
              >
                <div className="candidate-summary-detail__reviewer">
                  <Tag bordered={false} className="candidate-summary-detail__reviewer-name-tag">
                    {detail.recommenderName}
                  </Tag>
                  <Typography.Text type="secondary">{detail.recommenderOrgTitle || "-"}</Typography.Text>
                </div>
                <div className="candidate-summary-detail__ability-content">
                  <div className="candidate-summary-detail__ability-cell">
                    <Tag bordered={false} className="candidate-summary-detail__metric-tag">
                      定性
                    </Tag>
                    <span className="candidate-summary-detail__ability-text">{detail.qualitative || "-"}</span>
                  </div>
                  <div className="candidate-summary-detail__ability-cell candidate-summary-detail__ability-cell--score">
                    <Tag bordered={false} className="candidate-summary-detail__metric-tag candidate-summary-detail__metric-tag--score">
                      定量
                    </Tag>
                    <span className="candidate-summary-detail__item-score">
                      {detail.quantitative === undefined ? "-" : detail.quantitative.toFixed(1)}
                    </span>
                  </div>
                </div>
              </List.Item>
            )}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={selectedRecommenderKey ? "该推荐人在此项评价中暂无内容" : "暂无评价"}
          />
        )}
      </section>
    );
  }

  function renderSameNameSummaryRefs(item: CandidateSummary) {
    if (!item.same_name_related_summaries.length) {
      return null;
    }

    return (
      <div className="candidate-summary-detail__same-name-list">
        {item.same_name_related_summaries.map((summary) => (
          <div
            key={`${summary.summary_index}-${summary.candidate_org_title}`}
            className={
              summary.is_current
                ? "candidate-summary-detail__same-name-item is-current"
                : "candidate-summary-detail__same-name-item"
            }
          >
            <div className="candidate-summary-detail__same-name-head">
              <Tag color={summary.is_current ? "geekblue" : "default"}>序号 {summary.summary_index}</Tag>
              <Typography.Text strong>{summary.candidate_org_title || "-"}</Typography.Text>
              <Typography.Text type="secondary">{summary.recommender_count} 人推荐</Typography.Text>
            </div>
            <div className="candidate-summary-detail__same-name-files">
              {summary.file_names.length ? `来源文件：${summary.file_names.join("、")}` : "来源文件：-"}
            </div>
          </div>
        ))}
      </div>
    );
  }

  function openEditModal(item: CandidateSummary) {
    setEditingSummary(item);
    setEditingOrgTitle(item.candidate_org_title);
  }

  function closeEditModal() {
    setEditingSummary(null);
    setEditingOrgTitle("");
  }

  async function handleSaveOrgTitle() {
    if (!editingSummary) {
      return;
    }

    setActionLoading(true);
    try {
      const result = await updateCandidateSummaryOrgTitle({
        record_ids: editingSummary.source_records.map((record) => record.id),
        candidate_name: editingSummary.candidate_name,
        current_candidate_org_title: editingSummary.candidate_org_title,
        next_candidate_org_title: editingOrgTitle,
      });
      message.success(result.message);
      closeEditModal();
      await refreshSummaryData();
    } catch (error: any) {
      message.error(error?.response?.data?.detail || "保存失败，请稍后重试");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleConfirmSameName(item: CandidateSummary) {
    setActionLoading(true);
    try {
      const result = await confirmCandidateSummarySameName({
        candidate_name: item.candidate_name,
        org_titles: item.same_name_org_titles,
      });
      message.success(result.message);
      await refreshSummaryData();
    } catch (error: any) {
      message.error(error?.response?.data?.detail || "确认失败，请刷新后重试");
    } finally {
      setActionLoading(false);
    }
  }

  function toggleSelectedRecommender(item: CandidateSummary, recommenderKey: string) {
    const summaryKey = buildSummaryKey(item);
    setSelectedRecommenders((previous) => ({
      ...previous,
      [summaryKey]: previous[summaryKey] === recommenderKey ? undefined : recommenderKey,
    }));
  }

  function renderExpandedRow(item: CandidateSummary) {
    const summaryKey = buildSummaryKey(item);
    const selectedRecommenderKey = selectedRecommenders[summaryKey];
    const reviewerAccentMap = buildRecommenderAccentMap(item);

    return (
      <div className="candidate-summary-detail">
        {item.same_name_conflict ? (
          <Alert
            type={item.same_name_confirmed ? "info" : "warning"}
            showIcon
            className="candidate-summary-detail__alert"
            message={
              item.same_name_confirmed
                ? "该姓名已确认存在多位不同人员，以下是各重名记录在人员信息卡片中的序号和来源文件。"
                : "当前这行存在同名但单位与职务不一致的情况，以下是相关记录在人员信息卡片中的序号和来源文件。"
            }
            description={
              <div className="candidate-summary-detail__same-name-wrap">
                <div className="candidate-summary-detail__conflict-list">
                  {item.same_name_org_titles.map((orgTitle) => (
                    <Tag key={orgTitle} color="orange">
                      {orgTitle || "-"}
                    </Tag>
                  ))}
                </div>
                {renderSameNameSummaryRefs(item)}
              </div>
            }
            action={
              <div className="candidate-summary-detail__actions">
                <Button size="small" onClick={() => openEditModal(item)}>
                  修改当前行单位与职务
                </Button>
                {!item.same_name_confirmed ? (
                  <Button size="small" type="primary" loading={actionLoading} onClick={() => void handleConfirmSameName(item)}>
                    确认重名
                  </Button>
                ) : null}
              </div>
            }
          />
        ) : null}

        <section className="candidate-summary-detail__section">
          <div className="candidate-summary-detail__section-title">推荐人名单</div>
          <div className="candidate-summary-detail__recommender-pills">
            {item.recommenders.map((recommender) => (
              <button
                key={`${recommender.name}-${recommender.org_title}`}
                type="button"
                className={
                  selectedRecommenderKey === buildRecommenderKey(recommender.name, recommender.org_title || "")
                    ? "candidate-summary-detail__recommender-pill is-active"
                    : "candidate-summary-detail__recommender-pill"
                }
                style={buildReviewerStyle(reviewerAccentMap[buildRecommenderKey(recommender.name, recommender.org_title || "")])}
                onClick={() => toggleSelectedRecommender(item, buildRecommenderKey(recommender.name, recommender.org_title || ""))}
              >
                <span className="candidate-summary-detail__recommender-pill-name">{recommender.name}</span>
                <span className="candidate-summary-detail__recommender-pill-org">{recommender.org_title || "-"}</span>
              </button>
            ))}
          </div>
          <Typography.Text type="secondary" className="candidate-summary-detail__recommender-tip">
            {selectedRecommenderKey ? "当前仅显示该推荐人的评价，再次点击姓名可恢复显示全部。" : "点击任一推荐人姓名，可单独查看他的评价内容。"}
          </Typography.Text>
        </section>

        {ABILITY_GROUPS.map((group) =>
          renderAbilityDetails(group.title, item[group.key], group.className, reviewerAccentMap, selectedRecommenderKey),
        )}
      </div>
    );
  }

  const columns: TableColumnsType<CandidateSummary> = [
    {
      title: "序号",
      key: "index",
      width: 80,
      fixed: "left",
      render: (_: unknown, item) => item.summary_index,
    },
    {
      title: renderSearchableTitle("被推荐人", "candidate_name", "按被推荐人模糊搜索"),
      dataIndex: "candidate_name",
      width: 140,
      fixed: "left",
    },
    {
      title: "被推荐人单位与职务",
      dataIndex: "candidate_org_title",
      width: 240,
      ellipsis: true,
      render: (value: string | null | undefined) => renderText(value),
    },
    {
      title: "同名情况",
      dataIndex: "same_name_conflict",
      width: 130,
      render: (_: boolean, item) => {
        if (!item.same_name_conflict) {
          return "-";
        }
        return item.same_name_confirmed ? <Tag color="blue">已确认重名</Tag> : <Tag color="orange">重名/待核实</Tag>;
      },
    },
    {
      title: "储备类别",
      dataIndex: "reserve_categories",
      width: 180,
      ellipsis: true,
      render: (value: string[]) => renderJoinedText(value),
    },
    {
      title: "推荐人数",
      dataIndex: "recommender_count",
      width: 110,
    },
    {
      title: renderSearchableTitle("推荐人", "recommender_name", "按推荐人模糊搜索"),
      dataIndex: "recommenders",
      width: 220,
      ellipsis: true,
      render: (_: unknown, item) => renderRecommenders(item),
    },
    ...ABILITY_GROUPS.map((group) => buildAbilityGroup(group.title, group.key, group.className)),
  ];

  return (
    <div className="page-stack">
      <div className="upload-metrics-grid">
        <Card className="upload-metric-card upload-metric-card--emerald" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>👥</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">被推荐人数量 (去重)</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.unique_candidates || 0}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--gold" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>💼</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">推荐人数量</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.unique_recommenders || 0}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--placeholder" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>📊</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">备用指标卡1</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.metric_3 || 0}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--placeholder" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>📈</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">备用指标卡2</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.metric_4 || 0}</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card
        className="surface-card"
        style={{ minWidth: 0 }}
        title={`人员信息（共 ${total} 条）`}
        extra={
          <Button icon={<DownloadOutlined />} href={buildCandidateSummaryExportUrl(filters)} target="_blank">
            导出结果
          </Button>
        }
      >
        <Table
          className="recommendation-list-table"
          rowKey={(record) => `${record.candidate_name}__${record.candidate_org_title}`}
          dataSource={items}
          loading={loading}
          pagination={{
            current: currentPage,
            pageSize: PAGE_SIZE,
            total,
            showSizeChanger: false,
            onChange: (page) => {
              setCurrentPage(page);
              void loadData(filters, page);
            },
          }}
          columns={columns}
          expandable={{
            expandedRowRender: renderExpandedRow,
          }}
          scroll={{ x: "max-content", y: 560 }}
          sticky
        />
      </Card>

      <Modal
        title="修改被推荐人单位与职务"
        open={Boolean(editingSummary)}
        confirmLoading={actionLoading}
        onOk={() => void handleSaveOrgTitle()}
        onCancel={closeEditModal}
        okText="保存并刷新"
        cancelText="取消"
      >
        <div className="candidate-summary-edit-modal">
          <Typography.Paragraph type="secondary">
            这会批量更新当前汇总行对应的 {editingSummary?.source_records.length || 0} 条推荐记录。保存后，人员信息会立即按新值重新汇总。
          </Typography.Paragraph>
          <Typography.Text strong>被推荐人</Typography.Text>
          <div className="candidate-summary-edit-modal__name">{editingSummary?.candidate_name || "-"}</div>
          <Typography.Text strong>新的单位与职务</Typography.Text>
          <Input
            value={editingOrgTitle}
            maxLength={255}
            placeholder="请输入修正后的被推荐人单位与职务"
            onChange={(event) => setEditingOrgTitle(event.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
