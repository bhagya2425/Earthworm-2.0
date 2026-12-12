import asyncio

import pytest

from app import main
from app.core.config import Settings, get_settings


def test_seed_demo_data_defaults_to_false(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("SEED_DEMO_DATA", raising=False)
    settings = Settings(_env_file=None)
    assert settings.seed_demo_data is False


def test_lifespan_skips_demo_seeding_when_flag_is_false(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SEED_DEMO_DATA", "false")
    get_settings.cache_clear()

    create_all_called = False
    seed_called = False

    def fake_create_all(*args, **kwargs):
        nonlocal create_all_called
        create_all_called = True

    def fake_seed(db):
        nonlocal seed_called
        seed_called = True

    monkeypatch.setattr(main.Base.metadata, "create_all", fake_create_all)
    monkeypatch.setattr(main, "seed_initial_data", fake_seed)

    async def run_lifespan():
        async with main.lifespan(main.app):
            pass

    try:
        asyncio.run(run_lifespan())
    finally:
        monkeypatch.setenv("SEED_DEMO_DATA", "true")
        get_settings.cache_clear()

    assert create_all_called is True
    assert seed_called is False


def test_lifespan_runs_demo_seeding_only_when_flag_is_true(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("SEED_DEMO_DATA", "true")
    get_settings.cache_clear()

    create_all_called = False
    seed_called = False

    def fake_create_all(*args, **kwargs):
        nonlocal create_all_called
        create_all_called = True

    def fake_seed(db):
        nonlocal seed_called
        seed_called = True

    monkeypatch.setattr(main.Base.metadata, "create_all", fake_create_all)
    monkeypatch.setattr(main, "seed_initial_data", fake_seed)

    async def run_lifespan():
        async with main.lifespan(main.app):
            pass

    try:
        asyncio.run(run_lifespan())
    finally:
        get_settings.cache_clear()

    assert create_all_called is True
    assert seed_called is True
