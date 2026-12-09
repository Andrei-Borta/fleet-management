from decimal import Decimal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://fleet:fleet@localhost:5432/fleet"
    jwt_secret: str | None = None
    cors_origins: str = "http://localhost:4200"
    fuel_price_ron: Decimal = Decimal("10.50")
    # Plan due revisions when the API starts (#115). Tests turn it off.
    plan_revisions_on_startup: bool = True


settings = Settings()
