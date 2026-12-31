from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    database_url: str = ""
    test_database_url: str = ""
    postgres_user: str = "pfadikoch"
    postgres_db: str = "pfadikoch"
    postgres_password: str = ""
    postgres_host: str = "127.0.0.1"

    @property
    def dsn(self) -> URL:
        if self.database_url:
            return make_url(self.database_url).set(drivername="postgresql+asyncpg")
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            database=self.postgres_db,
        )

    @property
    def test_dsn(self) -> URL:
        if not self.test_database_url:
            raise ValueError(
                "Set TEST_DATABASE_URL to a dedicated PostgreSQL test server with CREATEDB."
            )
        return make_url(self.test_database_url).set(drivername="postgresql+asyncpg")

    supabase_url: str = ""
    supabase_anon_key: str = ""
    cors_origins: str = "http://localhost:5173"


@lru_cache
def get_settings() -> Settings:
    return Settings()
