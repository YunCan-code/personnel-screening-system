import { BarChartOutlined, DatabaseOutlined, InboxOutlined, MenuFoldOutlined, MenuUnfoldOutlined } from "@ant-design/icons";
import { Button, Layout, Menu, Spin, Typography } from "antd";
import { Suspense, lazy, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";

const { Sider, Content } = Layout;
const UploadPage = lazy(() => import("./pages/UploadPage"));
const BatchDetailPage = lazy(() => import("./pages/BatchDetailPage"));
const RecommendationListPage = lazy(() => import("./pages/RecommendationListPage"));
const RecommendationDetailPage = lazy(() => import("./pages/RecommendationDetailPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));

function RouteLoading() {
  return (
    <div className="route-loading">
      <Spin size="large" />
      <Typography.Text type="secondary">正在加载页面...</Typography.Text>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const selectedKey = location.pathname.startsWith("/reports")
    ? "/reports"
    : location.pathname.startsWith("/recommendations")
      ? "/recommendations"
      : "/upload";

  return (
    <Layout className="app-shell">
      <Sider
        width={240}
        collapsedWidth={64}
        collapsed={collapsed}
        trigger={null}
        theme="light"
        className={`app-sider${collapsed ? " is-collapsed" : ""}`}
      >
        <div className={`brand-block${collapsed ? " is-collapsed" : ""}`}>
          {!collapsed ? (
            <>
              <Typography.Title level={4}>推荐汇总后台</Typography.Title>
              <Typography.Paragraph>
                上传、查重、分析和追溯被推荐人的基础数据。
              </Typography.Paragraph>
            </>
          ) : null}
        </div>
        <Menu
          selectedKeys={[selectedKey]}
          mode="inline"
          inlineCollapsed={collapsed}
          onClick={({ key }) => navigate(key)}
          items={[
            { key: "/upload", icon: <InboxOutlined />, label: "上传与导入" },
            { key: "/recommendations", icon: <DatabaseOutlined />, label: "基础数据查询" },
            { key: "/reports", icon: <BarChartOutlined />, label: "分析报表" },
          ]}
        />
        <Button
          type="text"
          className="sider-toggle"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? "展开菜单" : "折叠菜单"}
        >
          <span className={`sider-toggle-icon${collapsed ? " is-collapsed" : ""}`}>
            {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          </span>
        </Button>
      </Sider>
      <Layout>
        <Content className="app-content">
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route path="/" element={<UploadPage />} />
              <Route path="/upload" element={<UploadPage />} />
              <Route path="/uploads/:batchId" element={<BatchDetailPage />} />
              <Route path="/recommendations" element={<RecommendationListPage />} />
              <Route path="/recommendations/:recordId" element={<RecommendationDetailPage />} />
              <Route path="/reports" element={<ReportsPage />} />
            </Routes>
          </Suspense>
        </Content>
      </Layout>
    </Layout>
  );
}
