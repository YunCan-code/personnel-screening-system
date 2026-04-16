# 推荐人基础数据汇总系统（MVP）

基于 `FastAPI + SQLAlchemy + React + Ant Design` 的内部管理后台，用于上传固定模板的推荐表、做文件级与业务级查重，并提供基础数据查询、批次追溯与导出能力。

## 目录结构

- `backend/`: FastAPI 服务，负责上传解析、查重、入库、查询和导出
- `frontend/`: React 管理后台，负责上传、批次结果查看和基础数据查询
- `样例文档/新建文档.xlsx`: 当前固定模板样例
- `一键启动.bat`: Windows 下双击即可启动前后端

## 一键启动

直接双击项目根目录下的 `一键启动.bat` 即可。

启动脚本会自动完成这些事情：

- 检查并创建 `backend/.env` 与 `frontend/.env`
- 检查后端 Python 依赖，不足时自动执行 `pip install -r requirements.txt`
- 检查前端依赖，不足时自动执行 `npm install`
- 分别在两个新 PowerShell 窗口中启动后端和前端
- 自动打开浏览器到 `http://127.0.0.1:5173`

## 后端启动

1. 进入 `backend/`
2. 安装依赖：`pip install -r requirements.txt`
3. 复制环境变量：`Copy-Item .env.example .env`
4. 启动服务：`uvicorn app.main:app --reload`

默认使用本地 SQLite：`sqlite:///./data/recommendations.db`

生产环境可改为 PostgreSQL，例如：

```env
DATABASE_URL=postgresql+psycopg://user:password@127.0.0.1:5432/recommendations
```

## 前端启动

1. 进入 `frontend/`
2. 安装依赖：`npm install`
3. 启动开发服务：`npm run dev`

默认通过 Vite 代理访问 `http://127.0.0.1:8000`

## 已实现能力

- 固定模板校验：识别 3 行表头和单工作表结构
- 合并单元格展开：支持推荐人、类别等上层字段向下继承
- 文件级查重：按 SHA-256 阻止重复上传
- 业务级查重：
  - 精确重复：相同推荐关系不重复入库
  - 疑似重复：同人同类别但推荐人不同，仅标记提示
- 批次追溯：保存每行原始快照、标准化数据和处理结果
- 基础数据查询：按被推荐人、推荐人、储备类别、记录时间筛选
- Excel 导出：导出当前查询结果

## 测试

后端已附带基础测试：

```powershell
cd backend
pytest
```

样例文件当前会得到以下结果：

- 识别到 6 行数据
- 成功入库 3 条记录
- 同文件内精确重复 3 条
- 第二次上传同文件会直接命中文件级重复
