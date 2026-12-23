import os

from dotenv import load_dotenv

load_dotenv()


class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./user_profile.db")
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "development-only-change-me")
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    cors_origins: list[str] = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
        if origin.strip()
    ]
    consul_enabled: bool = os.getenv("CONSUL_ENABLED", "false").lower() == "true"
    consul_url: str = os.getenv("CONSUL_URL", "http://localhost:8500")
    consul_service_name: str = os.getenv("CONSUL_SERVICE_NAME", "user-profile")
    consul_service_id: str = os.getenv("CONSUL_SERVICE_ID", "user-profile-1")
    consul_service_address: str = os.getenv("CONSUL_SERVICE_ADDRESS", "127.0.0.1")
    service_port: int = int(os.getenv("PORT", "9090"))
    metrics_enabled: bool = os.getenv("METRICS_ENABLED", "true").lower() == "true"


settings = Settings()
