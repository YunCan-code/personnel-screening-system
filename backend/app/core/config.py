from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)
DEFAULT_SQLITE_PATH = (DATA_DIR / "recommendations.db").as_posix()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Recommendation Import System"
    api_prefix: str = "/api"
    database_url: str = Field(
        default=f"sqlite:///{DEFAULT_SQLITE_PATH}",
        description="Use a PostgreSQL URL in production, for example postgresql+psycopg://user:pass@host/dbname",
    )
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    export_filename: str = "recommendations_export.xlsx"
    template_version: str = "fixed-template-v1"
    ai_enabled: bool = False
    ai_api_key: str | None = None
    ai_base_url: str | None = None
    ai_model: str | None = None
    ai_timeout_seconds: int = 30


settings = Settings()
