import { DownloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Empty, Input, List, Popover, Table, Tag, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { useEffect, useState } from "react";

import {
  buildCandidateSummaryExportUrl,
  getCandidateSummaries,
  getCandidateSummaryStats,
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

export default function RecommendationListPage() {
  const [items, setItems] = useState<CandidateSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [filters, setFilters] = useState<FilterState>({});
  const [searchDrafts, setSearchDrafts] = useState<FilterState>({});
  const [stats, setStats] = useState<CandidateSummaryStatsResponse | null>(null);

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

  useEffect(() => {
    void loadData({}, 1);
    getCandidateSummaryStats().then(setStats).catch(console.error);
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
    loadData(nextFilters, 1);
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

  function renderAbilityDetails(title: string, ability: AbilitySummary) {
    return (
      <section className="candidate-summary-detail__section" key={title}>
        <div className="candidate-summary-detail__section-title">{title}</div>
        <div className="candidate-summary-detail__ability-grid">
          <div className="candidate-summary-detail__ability-card">
            <div className="candidate-summary-detail__ability-card-title">定性评价</div>
            {ability.qualitative.items.length ? (
              <List
                size="small"
                dataSource={ability.qualitative.items}
                renderItem={(detail) => (
                  <List.Item className="candidate-summary-detail__list-item">
                    <div className="candidate-summary-detail__item-head">
                      <Typography.Text strong>{detail.recommender_name}</Typography.Text>
                      <Typography.Text type="secondary">{detail.recommender_org_title || "-"}</Typography.Text>
                    </div>
                    <div className="candidate-summary-detail__item-body">{detail.text}</div>
                  </List.Item>
                )}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无定性评价" />
            )}
          </div>

          <div className="candidate-summary-detail__ability-card">
            <div className="candidate-summary-detail__ability-card-title">定量评价</div>
            {ability.quantitative.items.length ? (
              <List
                size="small"
                dataSource={ability.quantitative.items}
                renderItem={(detail) => (
                  <List.Item className="candidate-summary-detail__list-item">
                    <div className="candidate-summary-detail__item-head">
                      <Typography.Text strong>{detail.recommender_name}</Typography.Text>
                      <Typography.Text type="secondary">{detail.recommender_org_title || "-"}</Typography.Text>
                    </div>
                    <div className="candidate-summary-detail__item-score">{detail.score.toFixed(1)}</div>
                  </List.Item>
                )}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无定量评分" />
            )}
          </div>
        </div>
      </section>
    );
  }

  function renderExpandedRow(item: CandidateSummary) {
    return (
      <div className="candidate-summary-detail">
        {item.same_name_conflict ? (
          <Alert
            type="warning"
            showIcon
            className="candidate-summary-detail__alert"
            message="该姓名对应多个单位与职务，建议核实名单是否存在重名或填写不规范。"
            description={
              <div className="candidate-summary-detail__conflict-list">
                {item.same_name_org_titles.map((orgTitle) => (
                  <Tag key={orgTitle} color="orange">
                    {orgTitle || "-"}
                  </Tag>
                ))}
              </div>
            }
          />
        ) : null}

        <section className="candidate-summary-detail__section">
          <div className="candidate-summary-detail__section-title">推荐人名单</div>
          <div className="candidate-summary-detail__tag-list">
            {item.recommenders.map((recommender) => (
              <Tag key={`${recommender.name}-${recommender.org_title}`} className="candidate-summary-detail__tag">
                {recommender.name}（{recommender.org_title || "-"}）
              </Tag>
            ))}
          </div>
        </section>

        {ABILITY_GROUPS.map((group) => renderAbilityDetails(group.title, item[group.key]))}
      </div>
    );
  }

  const columns: TableColumnsType<CandidateSummary> = [
    {
      title: "序号",
      key: "index",
      width: 80,
      fixed: "left",
      render: (_, __, index) => (currentPage - 1) * PAGE_SIZE + index + 1,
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
      render: (value: boolean) => (value ? <Tag color="orange">重名/待核实</Tag> : "-"),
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
    </div>
  );
}
