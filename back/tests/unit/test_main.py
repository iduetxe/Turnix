import importlib

from fastapi import FastAPI


def test_module_level_app_is_turnix_fastapi_instance() -> None:
    module = importlib.import_module("turnix_back.main")

    app = getattr(module, "app", None)

    assert isinstance(app, FastAPI)
    assert app.title == "Turnix API"
