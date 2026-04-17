import {
  DownloadOutlined,
  FilterFilled,
  FullscreenExitOutlined,
  FullscreenOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { Alert, Button, Card, Empty, Input, List, Modal, Popover, Skeleton, Table, Tag, Typography, message } from "antd";
import type { TableColumnsType } from "antd";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import {
  buildCandidateSummaryExportUrl,
  confirmCandidateSummarySameName,
  generateCandidateAiSummary,
  getCandidateSummaries,
  getCandidateAiSummary,
  getCandidateSummaryStats,
  regenerateCandidateAiSummary,
  updateCandidateSummaryOrgTitle,
} from "../api/client";
import type {
  AbilitySummary,
  CandidateAiAbilitySummary,
  CandidateAiOverallSummary,
  CandidateAiSummaryResponse,
  CandidateSummary,
  CandidateSummaryStatsResponse,
  QuantitativeOverviewItem,
} from "../types/api";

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
const AI_SUMMARY_HINT = "基于当前被推荐人的全部推荐定性文本自动提炼";
const OVERALL_AI_CLASSNAME = "ability-group--overall";
const ENABLE_AI_SUMMARY = false;
const EXPAND_COLUMN_WIDTH = 48;
const ABILITY_QUALITATIVE_COLUMN_WIDTH = 132;
const ABILITY_QUANTITATIVE_COLUMN_WIDTH = 144;
const ABILITY_GROUP_WIDTH = ABILITY_QUALITATIVE_COLUMN_WIDTH + ABILITY_QUANTITATIVE_COLUMN_WIDTH;
const CANDIDATE_SUMMARY_TABLE_WIDTH =
  EXPAND_COLUMN_WIDTH +
  80 +
  140 +
  240 +
  130 +
  180 +
  110 +
  220 +
  180 +
  200 +
  220 +
  ABILITY_GROUPS.length * ABILITY_GROUP_WIDTH;

type AbilityKey = (typeof ABILITY_GROUPS)[number]["key"];
type ReviewerAccent = {
  soft: string;
  border: string;
  pillBg: string;
  pillText: string;
};
type QuantitativeLevelKey = "excellent" | "good" | "average";

const REVIEWER_ACCENTS: ReviewerAccent[] = [
  { soft: "rgba(226, 241, 235, 0.95)", border: "#5a9b7d", pillBg: "#e1f2ea", pillText: "#1f5f47" },
  { soft: "rgba(235, 240, 252, 0.95)", border: "#6489d8", pillBg: "#e4ecff", pillText: "#274f98" },
  { soft: "rgba(247, 238, 252, 0.95)", border: "#9a6fc4", pillBg: "#f0e4ff", pillText: "#66408a" },
  { soft: "rgba(255, 241, 231, 0.95)", border: "#d58b43", pillBg: "#ffecd9", pillText: "#8a5314" },
  { soft: "rgba(240, 246, 232, 0.95)", border: "#7eab4b", pillBg: "#e9f5da", pillText: "#4d6d24" },
  { soft: "rgba(236, 244, 244, 0.95)", border: "#4d9c9c", pillBg: "#ddf3f3", pillText: "#1d6666" },
];
const QUANTITATIVE_LEVEL_META: Record<QuantitativeLevelKey, { label: string; className: string }> = {
  excellent: { label: "优秀", className: "is-excellent" },
  good: { label: "良好", className: "is-good" },
  average: { label: "一般", className: "is-average" },
};
const QUANTITATIVE_RULE_HINT = "定量评价：0-10 分，9 分及以上为优秀，7-8.9 分为良好，7 分以下为一般。";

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
  const [expandedRowKeys, setExpandedRowKeys] = useState<string[]>([]);
  const [aiSummaries, setAiSummaries] = useState<Record<number, CandidateAiSummaryResponse | undefined>>({});
  const [aiLoadingKeys, setAiLoadingKeys] = useState<Record<number, boolean>>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const cardShellRef = useRef<HTMLDivElement | null>(null);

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
      setExpandedRowKeys([]);
      setSelectedRecommenders({});
      setAiSummaries({});
      setAiLoadingKeys({});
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

  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(document.fullscreenElement === cardShellRef.current);
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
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

  function compareText(left?: string | null, right?: string | null) {
    return (left || "").localeCompare(right || "", "zh-CN", { numeric: true, sensitivity: "base" });
  }

  function matchesKeyword(value: string | null | undefined, keyword: string) {
    return (value || "").toLowerCase().includes(keyword.trim().toLowerCase());
  }

  function buildKeywordFilter<T>(placeholder: string, getValue: (record: T) => string) {
    return {
      filterDropdown: ({ selectedKeys, setSelectedKeys, confirm, clearFilters }: any) => (
        <div className="table-column-filter-dropdown">
          <Input
            allowClear
            autoFocus
            placeholder={placeholder}
            value={(selectedKeys[0] as string) ?? ""}
            onChange={(event) => {
              const nextValue = event.target.value;
              setSelectedKeys(nextValue ? [nextValue] : []);
            }}
            onPressEnter={() => confirm()}
          />
          <div className="table-column-filter-actions">
            <Button type="primary" size="small" onClick={() => confirm()}>
              筛选
            </Button>
            <Button
              size="small"
              onClick={() => {
                clearFilters?.();
                confirm({ closeDropdown: true });
              }}
            >
              重置
            </Button>
          </div>
        </div>
      ),
      filterIcon: (filtered: boolean) => (
        <FilterFilled className={filtered ? "table-column-filter-icon is-active" : "table-column-filter-icon"} />
      ),
      onFilter: (value: any, record: T) => matchesKeyword(getValue(record), String(value)),
    };
  }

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

  function extractErrorMessage(error: any, fallback: string) {
    return error?.response?.data?.detail || fallback;
  }

  async function fetchAiSummaryState(item: CandidateSummary, options?: { silent?: boolean }) {
    const recordId = item.latest_record_id;
    setAiLoadingKeys((previous) => ({ ...previous, [recordId]: true }));
    try {
      const response = await getCandidateAiSummary(recordId);
      setAiSummaries((previous) => ({ ...previous, [recordId]: response }));
      return response;
    } catch (error: any) {
      if (!options?.silent) {
        message.error(extractErrorMessage(error, "获取 AI 总结状态失败，请稍后重试"));
      }
      return undefined;
    } finally {
      setAiLoadingKeys((previous) => ({ ...previous, [recordId]: false }));
    }
  }

  async function ensureAiSummaryState(item: CandidateSummary) {
    if (aiSummaries[item.latest_record_id] || aiLoadingKeys[item.latest_record_id]) {
      return;
    }
    await fetchAiSummaryState(item, { silent: true });
  }

  async function handleGenerateAiSummary(item: CandidateSummary, force = false) {
    const recordId = item.latest_record_id;
    setAiLoadingKeys((previous) => ({ ...previous, [recordId]: true }));
    try {
      const response = force
        ? await regenerateCandidateAiSummary(recordId)
        : await generateCandidateAiSummary(recordId);
      setAiSummaries((previous) => ({ ...previous, [recordId]: response }));
      message.success(force ? "AI 总结已重新生成" : "AI 总结已生成");
    } catch (error: any) {
      message.error(extractErrorMessage(error, force ? "重新生成 AI 总结失败，请稍后重试" : "生成 AI 总结失败，请稍后重试"));
      await fetchAiSummaryState(item, { silent: true });
    } finally {
      setAiLoadingKeys((previous) => ({ ...previous, [recordId]: false }));
    }
  }

  async function toggleCardFullscreen() {
    if (!document.fullscreenEnabled || !cardShellRef.current) {
      message.warning("当前环境暂不支持全屏显示");
      return;
    }

    try {
      if (document.fullscreenElement === cardShellRef.current) {
        await document.exitFullscreen();
      } else {
        await cardShellRef.current.requestFullscreen();
      }
    } catch {
      message.error("切换全屏失败，请稍后重试");
    }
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

  function renderSummaryValueList(values: string[], separator = "；") {
    if (!values.length) {
      return "-";
    }

    const preview = values.join(separator);
    return (
      <Popover
        trigger="hover"
        placement="topLeft"
        content={
          <div className="summary-recommenders-popover">
            {values.map((value, index) => (
              <div key={`${value}-${index}`} className="summary-recommenders-popover__item">
                <Typography.Text>{value}</Typography.Text>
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

  function getQuantitativeLevel(score: number) {
    if (score >= 9) {
      return QUANTITATIVE_LEVEL_META.excellent;
    }
    if (score >= 7) {
      return QUANTITATIVE_LEVEL_META.good;
    }
    return QUANTITATIVE_LEVEL_META.average;
  }

  function renderQuantitativeLevelTag(score: number, className: string) {
    const level = getQuantitativeLevel(score);
    return (
      <Tag bordered={false} className={`${className} ${level.className}`}>
        {level.label}
      </Tag>
    );
  }

  function renderQuantitativeSummary(ability: AbilitySummary) {
    if (ability.quantitative.average === null || ability.quantitative.average === undefined) {
      return <span className="ability-summary-empty">-</span>;
    }

    return (
      <div className="ability-score-summary">
        <div className="ability-score-summary__head">
          <span className="ability-score-summary__value">{ability.quantitative.average.toFixed(1)}</span>
          {renderQuantitativeLevelTag(ability.quantitative.average, "ability-score-summary__tag")}
        </div>
        <span className="ability-score-summary__meta">{ability.quantitative.score_count} 人评分</span>
      </div>
    );
  }

  function getQuantitativeFilterValue(ability: AbilitySummary) {
    const average = ability.quantitative.average;
    if (average === null || average === undefined) {
      return "empty";
    }
    if (average >= 9) {
      return "excellent";
    }
    if (average >= 7) {
      return "good";
    }
    return "average";
  }

  function renderQuantitativeOverviewRows(items: QuantitativeOverviewItem[] = []) {
    if (!items.length) {
      return <div className="quantitative-overview-card__empty">暂无有效定量数据</div>;
    }

    return (
      <div className="quantitative-overview-card__list">
        {items.map((item) => (
          <div key={item.key} className="quantitative-overview-card__item">
            <span className="quantitative-overview-card__label">{item.label}</span>
            {item.average === null || item.average === undefined ? (
              <span className="quantitative-overview-card__empty">-</span>
            ) : (
              <div className="quantitative-overview-card__value-wrap">
                <span className="quantitative-overview-card__value">{item.average.toFixed(1)}分</span>
                {renderQuantitativeLevelTag(item.average, "quantitative-overview-card__tag")}
              </div>
            )}
          </div>
        ))}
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
      width: ABILITY_GROUP_WIDTH,
      onHeaderCell: () => ({ className: `ability-group-header ${groupClassName}` }),
      children: [
        {
          title: "定性汇总",
          key: `${abilityKey}-qualitative`,
          width: ABILITY_QUALITATIVE_COLUMN_WIDTH,
          className: `ability-group-cell ${groupClassName}`,
          onHeaderCell: () => ({ className: `ability-group-subheader ${groupClassName}` }),
          sorter: (left: CandidateSummary, right: CandidateSummary) =>
            left[abilityKey].qualitative.filled_count - right[abilityKey].qualitative.filled_count,
          filters: [
            { text: "有评价", value: "filled" },
            { text: "无评价", value: "empty" },
          ],
          onFilter: (value: any, record: CandidateSummary) =>
            value === "filled"
              ? record[abilityKey].qualitative.filled_count > 0
              : record[abilityKey].qualitative.filled_count === 0,
          render: (_: unknown, record: CandidateSummary) => renderQualitativeSummary(record[abilityKey]),
        },
        {
          title: "定量平均分",
          key: `${abilityKey}-quantitative`,
          width: ABILITY_QUANTITATIVE_COLUMN_WIDTH,
          className: `ability-group-cell ability-group-cell--end ${groupClassName}`,
          onHeaderCell: () => ({ className: `ability-group-subheader ability-group-subheader--end ${groupClassName}` }),
          sorter: (left: CandidateSummary, right: CandidateSummary) =>
            (left[abilityKey].quantitative.average ?? -1) - (right[abilityKey].quantitative.average ?? -1),
          filters: [
            { text: "优秀", value: "excellent" },
            { text: "良好", value: "good" },
            { text: "一般", value: "average" },
            { text: "暂无评分", value: "empty" },
          ],
          onFilter: (value: any, record: CandidateSummary) =>
            getQuantitativeFilterValue(record[abilityKey]) === value,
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
                    {detail.quantitative === undefined ? (
                      <span className="candidate-summary-detail__item-score">-</span>
                    ) : (
                      <div className="candidate-summary-detail__item-score-wrap">
                        <span className="candidate-summary-detail__item-score">{detail.quantitative.toFixed(1)}</span>
                        {renderQuantitativeLevelTag(detail.quantitative, "candidate-summary-detail__item-score-tag")}
                      </div>
                    )}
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

  function renderRecordMetaSection(item: CandidateSummary, selectedRecommenderKey?: string) {
    const visibleRecords = selectedRecommenderKey
      ? item.source_records.filter(
          (record) => buildRecommenderKey(record.recommender_name, record.recommender_org_title || "") === selectedRecommenderKey,
        )
      : item.source_records;

    return (
      <section className="candidate-summary-detail__section">
        <div className="candidate-summary-detail__section-title">记录信息</div>
        {visibleRecords.length ? (
          <List
            size="small"
            className="candidate-summary-detail__ability-list"
            dataSource={visibleRecords}
            renderItem={(record) => (
              <List.Item className="candidate-summary-detail__record-row">
                <div className="candidate-summary-detail__record-head">
                  <Tag bordered={false} className="candidate-summary-detail__reviewer-name-tag">
                    {record.recommender_name}
                  </Tag>
                  <Typography.Text type="secondary">{record.recommender_org_title || "-"}</Typography.Text>
                </div>
                <div className="candidate-summary-detail__record-meta">
                  <div className="candidate-summary-detail__record-meta-item">
                    <Tag bordered={false} className="candidate-summary-detail__metric-tag">
                      记录人
                    </Tag>
                    <span>{record.recorder_name || "-"}</span>
                  </div>
                  <div className="candidate-summary-detail__record-meta-item">
                    <Tag bordered={false} className="candidate-summary-detail__metric-tag candidate-summary-detail__metric-tag--score">
                      时间
                    </Tag>
                    <span>{record.recorded_at || "-"}</span>
                  </div>
                  <div className="candidate-summary-detail__record-meta-item is-remark">
                    <Tag bordered={false} className="candidate-summary-detail__metric-tag">
                      备注
                    </Tag>
                    <span className="candidate-summary-detail__ability-text">{record.remark || "-"}</span>
                  </div>
                </div>
              </List.Item>
            )}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={selectedRecommenderKey ? "该推荐人暂无记录信息" : "暂无记录信息"}
          />
        )}
      </section>
    );
  }

  function renderAiMetric(label: string, value: string) {
    return (
      <div className="candidate-ai-summary__metric">
        <Tag bordered={false} className="candidate-ai-summary__metric-tag">
          {label}
        </Tag>
        <div className="candidate-ai-summary__metric-text">{value}</div>
      </div>
    );
  }

  function renderAiAbilityCard(title: string, className: string, summary: CandidateAiAbilitySummary) {
    return (
      <article className={`candidate-ai-summary__card ${className}`}>
        <div className="candidate-ai-summary__card-head">
          <Tag bordered={false} className={`candidate-summary-detail__ability-title-tag ${className}`}>
            {title}
          </Tag>
        </div>
        <div className="candidate-ai-summary__card-body">
          {renderAiMetric("亮点", summary.strengths)}
          {renderAiMetric("待观察点", summary.risks)}
          {renderAiMetric("一句结论", summary.conclusion)}
        </div>
      </article>
    );
  }

  function renderAiOverallCard(summary: CandidateAiOverallSummary) {
    return (
      <article className={`candidate-ai-summary__card candidate-ai-summary__card--overall ${OVERALL_AI_CLASSNAME}`}>
        <div className="candidate-ai-summary__card-head">
          <Tag bordered={false} className={`candidate-summary-detail__ability-title-tag ${OVERALL_AI_CLASSNAME}`}>
            总评
          </Tag>
        </div>
        <div className="candidate-ai-summary__card-body">
          {renderAiMetric("综合优势", summary.strengths)}
          {renderAiMetric("主要风险", summary.risks)}
          {renderAiMetric("推荐判断", summary.recommendation)}
        </div>
      </article>
    );
  }

  function renderAiSummaryPanel(item: CandidateSummary) {
    if (!ENABLE_AI_SUMMARY) {
      return null;
    }

    const aiSummary = aiSummaries[item.latest_record_id];
    const isAiLoading = Boolean(aiLoadingKeys[item.latest_record_id]);
    const canGenerate = aiSummary ? aiSummary.enabled : true;
    const shouldRegenerate = aiSummary ? aiSummary.status === "ready" || aiSummary.status === "stale" || aiSummary.status === "error" : false;

    return (
      <section className="candidate-summary-detail__section candidate-ai-summary">
        <div className="candidate-ai-summary__header">
          <div className="candidate-ai-summary__copy">
            <div className="candidate-summary-detail__section-title">AI总结</div>
            <Typography.Text type="secondary" className="candidate-ai-summary__hint">
              {AI_SUMMARY_HINT}
            </Typography.Text>
          </div>
          <div className="candidate-ai-summary__actions">
            <Button
              type="primary"
              loading={isAiLoading}
              disabled={!canGenerate}
              icon={shouldRegenerate ? <ReloadOutlined /> : undefined}
              onClick={() => void handleGenerateAiSummary(item, shouldRegenerate)}
            >
              {shouldRegenerate ? "重新生成" : "生成AI总结"}
            </Button>
          </div>
        </div>

        {aiSummary && !aiSummary.enabled ? (
          <Alert
            type="info"
            showIcon
            message="AI 总结未启用"
            description={aiSummary.error_message || "请先在后端配置 AI_ENABLED、AI_API_KEY、AI_BASE_URL 和 AI_MODEL。"}
          />
        ) : null}

        {aiSummary?.status === "stale" ? (
          <Alert
            type="warning"
            showIcon
            message="底层推荐数据已变化"
            description="当前缓存总结已经过期，请点击“重新生成”以获取最新结果。"
          />
        ) : null}

        {aiSummary?.status === "error" ? (
          <Alert
            type="error"
            showIcon
            message="AI 总结生成失败"
            description={aiSummary.error_message || "本次生成未成功，可稍后重试。"}
          />
        ) : null}

        {isAiLoading && !aiSummary ? <Skeleton active paragraph={{ rows: 5 }} /> : null}

        {!isAiLoading && (!aiSummary || aiSummary.status === "not_generated") ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="点击“生成AI总结”后，可查看 6 个能力维度与总评的结构化概括。"
          />
        ) : null}

        {aiSummary?.status === "ready" && aiSummary.summary ? (
          <>
            <div className="candidate-ai-summary__meta">
              <Typography.Text type="secondary">
                {`生成时间：${aiSummary.generated_at ? new Date(aiSummary.generated_at).toLocaleString("zh-CN") : "-"}`}
              </Typography.Text>
              <Typography.Text type="secondary">{`模型：${aiSummary.model_name || "-"}`}</Typography.Text>
            </div>
            <div className="candidate-ai-summary__grid">
              {ABILITY_GROUPS.map((group) => renderAiAbilityCard(group.title, group.className, aiSummary.summary![group.key]))}
              {renderAiOverallCard(aiSummary.summary.overall)}
            </div>
          </>
        ) : null}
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

        {renderAiSummaryPanel(item)}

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

        {renderRecordMetaSection(item, selectedRecommenderKey)}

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
      sorter: (left, right) => left.summary_index - right.summary_index,
      render: (_: unknown, item) => item.summary_index,
    },
    {
      title: renderSearchableTitle("被推荐人", "candidate_name", "按被推荐人模糊搜索"),
      dataIndex: "candidate_name",
      width: 140,
      fixed: "left",
      sorter: (left, right) => compareText(left.candidate_name, right.candidate_name),
    },
    {
      title: "被推荐人单位与职务",
      dataIndex: "candidate_org_title",
      width: 240,
      ellipsis: true,
      sorter: (left, right) => compareText(left.candidate_org_title, right.candidate_org_title),
      ...buildKeywordFilter<CandidateSummary>("按单位与职务筛选", (record) => record.candidate_org_title || ""),
      render: (value: string | null | undefined) => renderText(value),
    },
    {
      title: "同名情况",
      dataIndex: "same_name_conflict",
      width: 130,
      sorter: (left, right) =>
        Number(left.same_name_conflict) - Number(right.same_name_conflict) ||
        Number(left.same_name_confirmed) - Number(right.same_name_confirmed),
      filters: [
        { text: "正常", value: "normal" },
        { text: "重名/待核实", value: "pending" },
        { text: "已确认重名", value: "confirmed" },
      ],
      onFilter: (value: any, item) => {
        if (value === "normal") {
          return !item.same_name_conflict;
        }
        if (value === "pending") {
          return item.same_name_conflict && !item.same_name_confirmed;
        }
        return item.same_name_conflict && item.same_name_confirmed;
      },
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
      sorter: (left, right) =>
        compareText(renderJoinedText(left.reserve_categories), renderJoinedText(right.reserve_categories)),
      filters: Array.from(new Set(items.flatMap((item) => item.reserve_categories)))
        .filter(Boolean)
        .map((category) => ({ text: category, value: category })),
      filterSearch: true,
      onFilter: (value: any, item) => item.reserve_categories.includes(String(value)),
      render: (value: string[]) => renderJoinedText(value),
    },
    {
      title: "推荐人数",
      dataIndex: "recommender_count",
      width: 110,
      sorter: (left, right) => left.recommender_count - right.recommender_count,
      filters: [
        { text: "1 人", value: "1" },
        { text: "2 人", value: "2" },
        { text: "3 人及以上", value: "3+" },
      ],
      onFilter: (value: any, item) => {
        if (value === "3+") {
          return item.recommender_count >= 3;
        }
        return item.recommender_count === Number(value);
      },
    },
    {
      title: renderSearchableTitle("推荐人", "recommender_name", "按推荐人模糊搜索"),
      dataIndex: "recommenders",
      width: 220,
      ellipsis: true,
      sorter: (left, right) =>
        compareText(
          left.recommenders.map((item) => item.name).join("、"),
          right.recommenders.map((item) => item.name).join("、"),
        ),
      render: (_: unknown, item) => renderRecommenders(item),
    },
    {
      title: "记录人",
      dataIndex: "recorder_names",
      width: 180,
      ellipsis: true,
      sorter: (left, right) =>
        compareText(left.recorder_names.join("、"), right.recorder_names.join("、")),
      ...buildKeywordFilter<CandidateSummary>("按记录人筛选", (record) => record.recorder_names.join("、")),
      render: (value: string[]) => renderSummaryValueList(value, "、"),
    },
    {
      title: "记录时间",
      dataIndex: "recorded_at_values",
      width: 200,
      ellipsis: true,
      sorter: (left, right) =>
        compareText(left.recorded_at_values.join("；"), right.recorded_at_values.join("；")),
      ...buildKeywordFilter<CandidateSummary>("按记录时间筛选", (record) => record.recorded_at_values.join("；")),
      render: (value: string[]) => renderSummaryValueList(value, "；"),
    },
    {
      title: "备注汇总",
      dataIndex: "remarks",
      width: 220,
      ellipsis: true,
      sorter: (left, right) => compareText(left.remarks.join("；"), right.remarks.join("；")),
      ...buildKeywordFilter<CandidateSummary>("按备注内容筛选", (record) => record.remarks.join("；")),
      render: (value: string[]) => renderSummaryValueList(value, "；"),
    },
    ...ABILITY_GROUPS.map((group) => buildAbilityGroup(group.title, group.key, group.className)),
  ];
  const quantitativeOverview = stats?.quantitative_overview || [];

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

        <Card className="upload-metric-card upload-metric-card--cyan" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>📊</span>
            </div>
            <div className="upload-metric-copy quantitative-overview-card">
              <span className="upload-metric-label">定量平均分（前三项）</span>
              {renderQuantitativeOverviewRows(quantitativeOverview.slice(0, 3))}
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--rose" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>📈</span>
            </div>
            <div className="upload-metric-copy quantitative-overview-card">
              <span className="upload-metric-label">定量平均分（后三项）</span>
              {renderQuantitativeOverviewRows(quantitativeOverview.slice(3, 6))}
            </div>
          </div>
        </Card>
      </div>

      <div
        ref={cardShellRef}
        className={isFullscreen ? "candidate-summary-card-shell is-fullscreen" : "candidate-summary-card-shell"}
      >
        <Card
          className={isFullscreen ? "surface-card candidate-summary-card is-fullscreen" : "surface-card candidate-summary-card"}
          style={{ minWidth: 0 }}
          title={`人员信息（共 ${total} 条）`}
          extra={
            <div className="candidate-summary-card__actions">
              <Button
                icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                onClick={() => void toggleCardFullscreen()}
              >
                {isFullscreen ? "退出全屏" : "全屏显示"}
              </Button>
              <Button icon={<DownloadOutlined />} href={buildCandidateSummaryExportUrl(filters)} target="_blank">
                导出结果
              </Button>
            </div>
          }
        >
          <div className="candidate-summary-card__rule-hint">{QUANTITATIVE_RULE_HINT}</div>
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
              columnWidth: EXPAND_COLUMN_WIDTH,
              fixed: "left",
              expandedRowKeys,
              expandedRowRender: renderExpandedRow,
              onExpand: (expanded, record) => {
                const rowKey = buildSummaryKey(record);
                setExpandedRowKeys((previous) =>
                  expanded ? Array.from(new Set([...previous, rowKey])) : previous.filter((key) => key !== rowKey),
                );
                if (expanded && ENABLE_AI_SUMMARY) {
                  void ensureAiSummaryState(record);
                }
              },
            }}
            scroll={{ x: CANDIDATE_SUMMARY_TABLE_WIDTH, y: isFullscreen ? "calc(100vh - 240px)" : 560 }}
            sticky
          />
        </Card>
      </div>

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
