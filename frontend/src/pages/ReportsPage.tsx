import { Bar, Column } from "@ant-design/plots";
import type { ColumnsType } from "antd/es/table";
import { Alert, Card, Empty, Select, Space, Spin, Table, Tag, Typography, message } from "antd";
import { useEffect, useMemo, useState } from "react";

import { getReportOverview } from "../api/client";
import type {
  CandidateRankingItem,
  ProblemCandidateItem,
  RecommenderRankingItem,
  ReportOverviewResponse,
  SameNameStatus,
} from "../types/api";

const SAME_NAME_STATUS_META: Record<SameNameStatus, { label: string; color: string }> = {
  normal: { label: "正常", color: "default" },
  pending: { label: "待核实", color: "orange" },
  confirmed: { label: "已确认重名", color: "blue" },
};

function renderScore(value?: number | null) {
  return value === null || value === undefined ? "-" : value.toFixed(1);
}

function renderSameNameStatus(status: SameNameStatus) {
  const meta = SAME_NAME_STATUS_META[status];
  return <Tag color={meta.color}>{meta.label}</Tag>;
}

export default function ReportsPage() {
  const [loading, setLoading] = useState(false);
  const [reserveCategory, setReserveCategory] = useState<string>();
  const [report, setReport] = useState<ReportOverviewResponse | null>(null);

  useEffect(() => {
    void loadReport();
  }, [reserveCategory]);

  async function loadReport() {
    setLoading(true);
    try {
      const response = await getReportOverview({ reserve_category: reserveCategory });
      setReport(response);
    } catch (error: any) {
      message.error(error?.response?.data?.detail || "加载分析报表失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  const abilityAverageData = useMemo(
    () =>
      (report?.ability_overview || []).map((item) => ({
        label: item.label,
        average: item.average ?? 0,
      })),
    [report],
  );

  const abilityLevelData = useMemo(
    () =>
      (report?.ability_overview || []).flatMap((item) =>
        item.levels.map((level) => ({
          ability: item.label,
          level: level.label,
          count: level.count,
        })),
      ),
    [report],
  );

  const candidateChartData = useMemo(
    () =>
      (report?.candidate_ranking || []).map((item) => ({
        shortName: `${item.rank}. ${item.candidate_name}`,
        fullName: `${item.candidate_name} / ${item.candidate_org_title || "-"}`,
        count: item.recommender_count,
      })),
    [report],
  );

  const recommenderChartData = useMemo(
    () =>
      (report?.recommender_ranking || []).flatMap((item) => [
        {
          shortName: `${item.rank}. ${item.recommender_name}`,
          fullName: `${item.recommender_name} / ${item.recommender_org_title || "-"}`,
          metric: "提交记录数",
          count: item.record_count,
        },
        {
          shortName: `${item.rank}. ${item.recommender_name}`,
          fullName: `${item.recommender_name} / ${item.recommender_org_title || "-"}`,
          metric: "覆盖候选人数",
          count: item.candidate_count,
        },
      ]),
    [report],
  );

  const candidateColumns: ColumnsType<CandidateRankingItem> = [
    { title: "排名", dataIndex: "rank", width: 76 },
    { title: "被推荐人", dataIndex: "candidate_name", width: 120 },
    { title: "单位与职务", dataIndex: "candidate_org_title", ellipsis: true, width: 220 },
    {
      title: "储备类别",
      dataIndex: "reserve_categories",
      width: 180,
      render: (value: string[]) => (value.length ? value.join("、") : "-"),
    },
    { title: "推荐人数", dataIndex: "recommender_count", width: 100 },
    {
      title: "综合均分",
      dataIndex: "overall_average",
      width: 100,
      render: (value: number | null | undefined) => renderScore(value),
    },
  ];

  const recommenderColumns: ColumnsType<RecommenderRankingItem> = [
    { title: "排名", dataIndex: "rank", width: 76 },
    { title: "推荐人", dataIndex: "recommender_name", width: 120 },
    { title: "单位与职务", dataIndex: "recommender_org_title", ellipsis: true, width: 220 },
    { title: "提交记录数", dataIndex: "record_count", width: 110 },
    { title: "覆盖候选人数", dataIndex: "candidate_count", width: 120 },
    {
      title: "平均打分",
      dataIndex: "overall_average",
      width: 100,
      render: (value: number | null | undefined) => renderScore(value),
    },
  ];

  const problemColumns: ColumnsType<ProblemCandidateItem> = [
    { title: "排名", dataIndex: "rank", width: 76 },
    { title: "被推荐人", dataIndex: "candidate_name", width: 120 },
    { title: "单位与职务", dataIndex: "candidate_org_title", ellipsis: true, width: 220 },
    { title: "问题数", dataIndex: "issue_count", width: 90 },
    { title: "缺少定性项", dataIndex: "missing_qualitative_count", width: 110 },
    { title: "缺少定量项", dataIndex: "missing_quantitative_count", width: 110 },
    {
      title: "重名状态",
      dataIndex: "same_name_status",
      width: 110,
      render: (value: SameNameStatus) => renderSameNameStatus(value),
    },
  ];

  return (
    <div className="page-stack report-page">
      <Card className="surface-card report-filter-card" bordered={false}>
        <div className="report-filter-bar">
          <div>
            <Typography.Title level={4}>分析报表</Typography.Title>
            <Typography.Paragraph>
              从推荐热度、能力评分、推荐人活跃度和数据质量四个角度快速查看当前汇总数据。
            </Typography.Paragraph>
          </div>
          <Space size="middle" wrap>
            <div className="report-filter-field">
              <span className="report-filter-label">储备类别</span>
              <Select
                allowClear
                placeholder="全部类别"
                style={{ width: 220 }}
                value={reserveCategory}
                options={(report?.reserve_category_options || []).map((item) => ({ label: item, value: item }))}
                onChange={(value) => setReserveCategory(value)}
              />
            </div>
          </Space>
        </div>
      </Card>

      <Alert
        type="info"
        showIcon
        message="报表页展示的是只读分析结果"
        description="筛选仅影响当前页面的统计、图表和榜单，不会修改基础数据。"
      />

      <Spin spinning={loading}>
        {!report ? (
          <Card className="surface-card" bordered={false}>
            <Empty description="暂无报表数据" />
          </Card>
        ) : (
          <div className="report-content">
            <section className="report-metric-grid">
              {report.overview_cards.map((item) => (
                <Card key={item.key} className="surface-card report-metric-card" bordered={false}>
                  <div className="report-metric-card__label">{item.label}</div>
                  <div className="report-metric-card__value">
                    {Number.isInteger(item.value) ? item.value.toFixed(0) : item.value.toFixed(1)}
                    <span>{item.suffix || ""}</span>
                  </div>
                  <div className="report-metric-card__desc">{item.description || "-"}</div>
                </Card>
              ))}
            </section>

            <section className="report-grid-two">
              <Card className="surface-card report-chart-card" bordered={false} title="六项能力平均分">
                <div className="report-chart-tip">数值越高，说明这一项整体评价越好。</div>
                {report.ability_overview.some((item) => item.score_count > 0) ? (
                  <Bar
                    height={320}
                    data={abilityAverageData}
                    xField="average"
                    yField="label"
                    colorField="label"
                    legend={false}
                    axis={{ x: { title: "平均分" } }}
                    label={{ text: "average", position: "right", formatter: (datum: { average: number }) => datum.average.toFixed(1) }}
                  />
                ) : (
                  <Empty description="暂无有效定量评分" />
                )}
              </Card>

              <Card className="surface-card report-chart-card" bordered={false} title="六项能力等级分布">
                <div className="report-chart-tip">同一项能力里，优秀、良好、一般分别有多少人。</div>
                {abilityLevelData.some((item) => item.count > 0) ? (
                  <Column
                    height={320}
                    data={abilityLevelData}
                    xField="ability"
                    yField="count"
                    colorField="level"
                    group
                    axis={{ y: { title: "人数" } }}
                  />
                ) : (
                  <Empty description="暂无可展示的等级分布" />
                )}
              </Card>
            </section>

            <section className="report-grid-two">
              <Card className="surface-card report-chart-card" bordered={false} title="热门候选人 Top 10">
                <div className="report-chart-tip">柱子越高，说明这个人被推荐的次数越多。</div>
                {candidateChartData.length ? (
                  <Column
                    height={340}
                    data={candidateChartData}
                    xField="shortName"
                    yField="count"
                    legend={false}
                    axis={{
                      x: { labelAutoRotate: true },
                      y: { title: "推荐人数" },
                    }}
                    tooltip={{
                      title: (datum: { fullName: string }) => datum.fullName,
                    }}
                    label={{ text: "count", position: "top" }}
                  />
                ) : (
                  <Empty description="暂无热门候选人数据" />
                )}
              </Card>

              <Card className="surface-card report-chart-card" bordered={false} title="推荐人活跃度 Top 10">
                <div className="report-chart-tip">每个人有两根柱子：一根看他提交了多少条推荐，一根看他推荐了多少位不同候选人。</div>
                {recommenderChartData.length ? (
                  <Column
                    height={340}
                    data={recommenderChartData}
                    xField="shortName"
                    yField="count"
                    colorField="metric"
                    group
                    axis={{
                      x: { labelAutoRotate: true },
                      y: { title: "数量" },
                    }}
                    tooltip={{
                      title: (datum: { fullName: string }) => datum.fullName,
                    }}
                  />
                ) : (
                  <Empty description="暂无推荐人活跃数据" />
                )}
              </Card>
            </section>

            <section className="report-grid-two">
              <Card className="surface-card report-table-card" bordered={false} title="热门候选人榜单">
                <Table
                  size="small"
                  rowKey={(record) => `${record.candidate_name}-${record.candidate_org_title}`}
                  columns={candidateColumns}
                  dataSource={report.candidate_ranking}
                  pagination={false}
                  scroll={{ x: 860 }}
                />
              </Card>

              <Card className="surface-card report-table-card" bordered={false} title="推荐人活跃榜单">
                <Table
                  size="small"
                  rowKey={(record) => `${record.recommender_name}-${record.recommender_org_title}`}
                  columns={recommenderColumns}
                  dataSource={report.recommender_ranking}
                  pagination={false}
                  scroll={{ x: 760 }}
                />
              </Card>
            </section>

            <section className="report-grid-two report-grid-two--narrow">
              <Card className="surface-card report-quality-card" bordered={false} title="数据质量看板">
                <div className="report-quality-grid">
                  <div className="report-quality-item">
                    <span className="report-quality-item__label">待核实重名</span>
                    <strong>{report.data_quality.pending_same_name_count}</strong>
                  </div>
                  <div className="report-quality-item">
                    <span className="report-quality-item__label">已确认重名</span>
                    <strong>{report.data_quality.confirmed_same_name_count}</strong>
                  </div>
                  <div className="report-quality-item">
                    <span className="report-quality-item__label">缺少定性评价的候选人</span>
                    <strong>{report.data_quality.missing_qualitative_count}</strong>
                  </div>
                  <div className="report-quality-item">
                    <span className="report-quality-item__label">缺少定量评分的候选人</span>
                    <strong>{report.data_quality.missing_quantitative_count}</strong>
                  </div>
                </div>
              </Card>

              <Card className="surface-card report-table-card" bordered={false} title="问题候选人榜单">
                <Table
                  size="small"
                  rowKey={(record) => `${record.candidate_name}-${record.candidate_org_title}`}
                  columns={problemColumns}
                  dataSource={report.data_quality.problem_candidates}
                  pagination={false}
                  scroll={{ x: 860 }}
                />
              </Card>
            </section>
          </div>
        )}
      </Spin>
    </div>
  );
}
