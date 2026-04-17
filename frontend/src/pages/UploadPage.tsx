import {
  CalendarOutlined,
  CheckCircleOutlined,
  FileAddOutlined,
  FileDoneOutlined,
  FieldTimeOutlined,
  FundProjectionScreenOutlined,
} from "@ant-design/icons";
import { Button, Card, Form, Input, Modal, Space, Table, Tag, Typography, Upload, message } from "antd";
import type { RcFile, UploadFile, UploadProps } from "antd/es/upload/interface";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { getUploadBatches, getUploadStats, uploadWorkbook, deleteUploadBatch } from "../api/client";
import type { UploadBatchSummary, UploadResponse, UploadStatsResponse } from "../types/api";

const metricCards = [
  {
    key: "total",
    label: "已上传文件",
    accent: "累计归档",
    valueKey: "total_uploaded_files" as const,
    icon: <FileDoneOutlined />,
    className: "upload-metric-card--emerald",
  },
  {
    key: "today",
    label: "今日上传文件",
    accent: "当天新增",
    valueKey: "today_uploaded_files" as const,
    icon: <CalendarOutlined />,
    className: "upload-metric-card--gold",
  },
  {
    key: "reserved-a",
    label: "预留指标",
    accent: "待后续补充",
    value: "--",
    icon: <FundProjectionScreenOutlined />,
    className: "upload-metric-card--placeholder",
  },
  {
    key: "reserved-b",
    label: "预留指标",
    accent: "待后续补充",
    value: "--",
    icon: <FieldTimeOutlined />,
    className: "upload-metric-card--placeholder",
  },
];

interface UploadSummaryState {
  total: number;
  success: number;
  duplicate: number;
  failed: number;
  warned: number;
  latestBatchId?: number;
  latestStatus?: string;
}

function getBatchStatusDisplay(batch: Pick<UploadBatchSummary, "status" | "failed_rows" | "suspected_duplicate_rows">) {
  if (batch.status === "completed_with_warnings") {
    if (batch.failed_rows > 0 && batch.suspected_duplicate_rows > 0) {
      return { color: "orange", label: "有提醒" };
    }
    if (batch.failed_rows > 0) {
      return { color: "red", label: "有失败行" };
    }
    if (batch.suspected_duplicate_rows > 0) {
      return { color: "orange", label: "有疑似重名" };
    }
    return { color: "orange", label: "有提醒" };
  }

  if (batch.status === "processing") {
    return { color: "blue", label: "处理中" };
  }
  if (batch.status === "completed") {
    return { color: "green", label: "已完成" };
  }
  if (batch.status === "failed") {
    return { color: "red", label: "失败" };
  }
  if (batch.status === "duplicate_file") {
    return { color: "gold", label: "重复文件" };
  }

  return { color: "default", label: batch.status };
}

export default function UploadPage() {
  const [files, setFiles] = useState<RcFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState({ current: 0, total: 0 });
  const [lastSummary, setLastSummary] = useState<UploadSummaryState | null>(null);
  const [stats, setStats] = useState<UploadStatsResponse>({
    total_uploaded_files: 0,
    today_uploaded_files: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const [batches, setBatches] = useState<UploadBatchSummary[]>([]);
  const [batchTotal, setBatchTotal] = useState(0);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteBatchId, setDeleteBatchId] = useState<number | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();

  async function loadStats() {
    setStatsLoading(true);
    try {
      const latestStats = await getUploadStats();
      setStats(latestStats);
    } finally {
      setStatsLoading(false);
    }
  }

  async function loadBatches(nextPage = page, nextPageSize = pageSize, nextKeyword = keyword) {
    setBatchesLoading(true);
    try {
      const response = await getUploadBatches({
        keyword: nextKeyword || undefined,
        skip: (nextPage - 1) * nextPageSize,
        limit: nextPageSize,
      });
      setBatches(response.items);
      setBatchTotal(response.total);
    } finally {
      setBatchesLoading(false);
    }
  }

  useEffect(() => {
    loadStats();
  }, []);

  useEffect(() => {
    loadBatches(page, pageSize, keyword);
  }, [page, pageSize, keyword]);

  function isExcelFile(file: File) {
    return file.name.toLowerCase().endsWith(".xlsx");
  }

  function buildFileKey(file: Pick<File, "name" | "size" | "lastModified">) {
    return `${file.name}__${file.size}__${file.lastModified}`;
  }

  function mergeFiles(nextFiles: RcFile[]) {
    setFiles((previous) => {
      const merged = [...previous];
      const existingKeys = new Set(previous.map((item) => buildFileKey(item)));

      nextFiles.forEach((file) => {
        if (!isExcelFile(file)) {
          return;
        }
        const key = buildFileKey(file);
        if (existingKeys.has(key)) {
          return;
        }
        existingKeys.add(key);
        merged.push(file);
      });

      return merged;
    });
  }

  function removeFile(targetFile: UploadFile) {
    setFiles((previous) => previous.filter((item) => buildFileKey(item) !== targetFile.uid));
  }

  const uploadProps: UploadProps = {
    multiple: true,
    beforeUpload: (nextFile) => {
      if (!isExcelFile(nextFile as RcFile)) {
        message.warning(`已跳过非 xlsx 文件：${nextFile.name}`);
        return Upload.LIST_IGNORE;
      }

      mergeFiles([nextFile as RcFile]);
      return false;
    },
    onRemove: (targetFile) => {
      removeFile(targetFile);
    },
    accept: ".xlsx",
    fileList: files.map(
      (file) =>
        ({
          uid: buildFileKey(file),
          name: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
          status: "done",
        }) as UploadFile,
    ),
  };

  async function handleSubmit() {
    if (!files.length) {
      message.warning("请先选择至少一个 xlsx 文件");
      return;
    }

    setSubmitting(true);
    setSubmitProgress({ current: 0, total: files.length });
    try {
      const results: UploadResponse[] = [];
      let failedCount = 0;

      for (const [index, file] of files.entries()) {
        setSubmitProgress({ current: index + 1, total: files.length });
        try {
          const result = await uploadWorkbook(file);
          results.push(result);
        } catch {
          failedCount += 1;
        }
      }

      const duplicateCount = results.filter((item) => item.duplicate_file).length;
      const warnedCount = results.filter(
        (item) =>
          !item.duplicate_file &&
          (item.status === "completed_with_warnings" || item.failed_rows > 0 || item.suspected_duplicate_rows > 0),
      ).length;
      const successCount = results.length - duplicateCount - warnedCount;
      const latestResult = results[results.length - 1];
      setLastSummary({
        total: files.length,
        success: successCount,
        duplicate: duplicateCount,
        failed: failedCount,
        warned: warnedCount,
        latestBatchId: latestResult?.batch_id,
        latestStatus: latestResult?.status,
      });

      if (failedCount === 0 && warnedCount === 0) {
        message.success(`批量上传完成，共 ${files.length} 个文件，成功 ${successCount} 个，重复 ${duplicateCount} 个`);
      } else {
        message.warning(
          `批量上传完成，共 ${files.length} 个文件，成功 ${successCount} 个，有提醒 ${warnedCount} 个，重复 ${duplicateCount} 个，请求失败 ${failedCount} 个`,
        );
      }

      await Promise.all([loadStats(), loadBatches(1, pageSize, keyword)]);
      setPage(1);
      setFiles([]);
    } catch (error) {
      message.error("上传失败，请检查后端服务是否已启动");
    } finally {
      setSubmitting(false);
      setSubmitProgress({ current: 0, total: 0 });
    }
  }

  function handlePickFolder() {
    folderInputRef.current?.click();
  }

  function handleFolderSelected(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files || []).filter(isExcelFile) as RcFile[];
    if (!selectedFiles.length) {
      message.warning("所选文件夹中没有可上传的 xlsx 文件");
      return;
    }

    mergeFiles(selectedFiles);
    message.success(`已加入 ${selectedFiles.length} 个 xlsx 文件`);
    event.target.value = "";
  }

  function handleDelete(batchId: number) {
    setDeleteBatchId(batchId);
    setDeleteModalVisible(true);
  }

  async function handleDeleteConfirm() {
    if (deleteBatchId) {
      try {
        await deleteUploadBatch(deleteBatchId);
        message.success("文件删除成功");
        await Promise.all([loadStats(), loadBatches(page, pageSize, keyword)]);
      } catch (error) {
        message.error("删除失败，请检查后端服务是否已启动");
      } finally {
        setDeleteModalVisible(false);
        setDeleteBatchId(null);
      }
    }
  }

  function handleDeleteCancel() {
    setDeleteModalVisible(false);
    setDeleteBatchId(null);
  }

  return (
    <div className="page-stack">
      <Card className="hero-card">
        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          <div>
            <Typography.Title level={2} style={{ marginTop: 0, marginBottom: 8, color: "white" }}>
              推荐人基础数据汇总
            </Typography.Title>
            <Typography.Paragraph style={{ maxWidth: 720, marginBottom: 0, color: "rgba(255,255,255,0.86)" }}>
              支持固定模板 Excel 上传、文件级查重、业务级查重、导入追溯和结构化查询。
            </Typography.Paragraph>
          </div>
        </Space>
      </Card>

      <div className="upload-metrics-grid">
        {metricCards.map((card) => (
          <Card
            key={card.key}
            className={`upload-metric-card surface-card ${card.className}`}
            bordered={false}
            loading={card.valueKey ? statsLoading : false}
          >
            <div className="upload-metric-layout">
              <span className="upload-metric-icon">{card.icon}</span>
              <div className="upload-metric-copy">
                <Typography.Text className="upload-metric-label">{card.label}</Typography.Text>
                <div className="upload-metric-value-row">
                  <Typography.Title level={2} className="upload-metric-value">
                    {card.valueKey ? stats[card.valueKey] : card.value}
                  </Typography.Title>
                  <Typography.Text className="upload-metric-accent">{card.accent}</Typography.Text>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card className="surface-card" title="上传 Excel">
        <Form layout="vertical">
          <Form.Item>
            <Upload.Dragger {...uploadProps}>
              <p className="ant-upload-drag-icon">
                <FileAddOutlined />
              </p>
              <p className="ant-upload-text">点击选择多个 `.xlsx` 文件，或直接拖拽文件/文件夹到这里</p>
              <p className="ant-upload-hint">系统会逐个上传并分析，先做文件哈希查重，再做业务规则校验；同一推荐人不能重复推荐同一被推荐人。</p>
            </Upload.Dragger>
          </Form.Item>
          <input
            ref={(node) => {
              folderInputRef.current = node;
              if (node) {
                node.setAttribute("webkitdirectory", "");
                node.setAttribute("directory", "");
              }
            }}
            type="file"
            multiple
            style={{ display: "none" }}
            onChange={handleFolderSelected}
          />
          <Space wrap>
            <Button onClick={handlePickFolder}>选择文件夹中的 xlsx</Button>
            <Button type="primary" size="large" loading={submitting} onClick={handleSubmit}>
              {submitting && submitProgress.total
                ? `批量上传中（${submitProgress.current}/${submitProgress.total}）`
                : `开始上传与分析${files.length ? `（${files.length} 个文件）` : ""}`}
            </Button>
            {files.length ? (
              <Typography.Text type="secondary">当前待上传：{files.length} 个文件</Typography.Text>
            ) : null}
          </Space>
        </Form>
      </Card>

      <Card
        className="surface-card"
        title="已上传文件"
        extra={
          <Input.Search
            allowClear
            placeholder="按文件名模糊查找"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onSearch={(value) => {
              const nextKeyword = value.trim();
              setPage(1);
              setKeyword(nextKeyword);
            }}
            style={{ width: 280 }}
          />
        }
      >
        <Table
          rowKey="id"
          loading={batchesLoading}
          dataSource={batches}
          pagination={{
            current: page,
            pageSize,
            total: batchTotal,
            showSizeChanger: true,
            showTotal: (total) => `共 ${total} 个文件`,
            onChange: (nextPage, nextPageSize) => {
              setPage(nextPage);
              setPageSize(nextPageSize);
            },
          }}
          locale={{ emptyText: keyword ? "没有找到匹配的文件" : "还没有上传文件" }}
          scroll={{ x: 'max-content' }}
          columns={[
            {
              title: "序号",
              key: "index",
              width: 90,
              render: (_: unknown, __: UploadBatchSummary, index: number) => (page - 1) * pageSize + index + 1,
            },
            {
              title: "文件名",
              dataIndex: "file_name",
              render: (value: string, item: UploadBatchSummary) => <Link to={`/uploads/${item.id}`}>{value}</Link>,
            },
            {
              title: "上传时间",
              dataIndex: "uploaded_at",
              width: 200,
              render: (value: string) => value.replace("T", " ").slice(0, 19),
            },
            {
              title: "状态",
              dataIndex: "status",
              width: 150,
              render: (value: string, item: UploadBatchSummary) => {
                const meta = getBatchStatusDisplay(item);
                let tooltip = meta.label;
                
                if (value === "completed") {
                  tooltip = `已完成，共${item.total_rows}条记录，全部成功插入`;
                } else if (value === "completed_with_warnings") {
                  tooltip = `已完成，共${item.total_rows}条记录，插入${item.inserted_rows}条，精确重复${item.exact_duplicate_rows}条，疑似重名${item.suspected_duplicate_rows}条，失败${item.failed_rows}条`;
                } else if (value === "failed") {
                  tooltip = `处理失败: ${item.error_message || "未知错误"}`;
                } else if (value === "duplicate_file") {
                  tooltip = `文件重复，重复于批次 ${item.duplicate_of_batch_id}`;
                }
                
                return (
                  <Link to={`/uploads/${item.id}`} style={{ textDecoration: 'none' }}>
                    <Tag color={meta.color} title={tooltip} style={{ cursor: 'pointer' }}>
                      {meta.label}
                    </Tag>
                  </Link>
                );
              },
            },
            {
              title: "操作",
              key: "action",
              width: 80,
              render: (_: any, item: UploadBatchSummary) => (
                <Button danger size="small" onClick={() => handleDelete(item.id)}>
                  删除
                </Button>
              ),
            },
          ]}
        />
      </Card>

      {lastSummary ? (
        <Card className="surface-card" title="最近一次导入结果">
          <Space direction="vertical">
            <Typography.Text>
              本次批量：<strong>{lastSummary.total}</strong> 个文件
            </Typography.Text>
            <Typography.Text>
              成功导入：<strong>{lastSummary.success}</strong> 个，有提醒：<strong>{lastSummary.warned}</strong> 个，重复文件：<strong>{lastSummary.duplicate}</strong> 个，请求失败：<strong>{lastSummary.failed}</strong> 个
            </Typography.Text>
            {lastSummary.latestBatchId ? (
              <>
                <Typography.Text>
                  最近一个批次 ID：<strong>{lastSummary.latestBatchId}</strong>
                </Typography.Text>
                <Typography.Text>
                  最近一个批次状态：<strong>{lastSummary.latestStatus}</strong>
                </Typography.Text>
                <Button icon={<CheckCircleOutlined />} onClick={() => navigate(`/uploads/${lastSummary.latestBatchId}`)}>
                  打开最近一个批次详情
                </Button>
              </>
            ) : null}
          </Space>
        </Card>
      ) : null}

      <Modal
        title="删除确认"
        open={deleteModalVisible}
        onOk={handleDeleteConfirm}
        onCancel={handleDeleteCancel}
        okText="确定"
        cancelText="取消"
      >
        <p>确定要删除这个文件吗？删除后将同时移除数据库中的相关数据。</p>
      </Modal>
    </div>
  );
}
