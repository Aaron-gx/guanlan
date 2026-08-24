"""Prompt 资产管理：系统提示词外置为 app/prompts/*.md 文件。

文件格式：
    ---
    name: kline_ai
    version: 1
    description: 一句话用途
    ---
    （系统提示词正文，原样使用）

设计（借鉴 life-kline promptLoader，去除加密）：
- 提示词作为可独立审校/版本化的文件资产，而非代码内联字符串；
- 启动后首次访问加载并缓存，进程重启生效新版本；
- 每个资产携带 name/version 元数据，便于审计与回归测试。
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

PROMPT_DIR = Path(__file__).resolve().parent.parent / "prompts"

_HEADER_RE = re.compile(r"\A---\s*\n(.*?)\n---\s*\n?", re.DOTALL)


@dataclass(frozen=True)
class PromptAsset:
    name: str
    version: int
    description: str
    body: str
    filename: str


def _parse(filename: str, text: str) -> PromptAsset:
    m = _HEADER_RE.match(text)
    if not m:
        raise ValueError(f"prompt 文件 {filename} 缺少元数据头（--- name/version ---）")
    meta: dict[str, str] = {}
    for line in m.group(1).splitlines():
        if ":" in line:
            k, _, v = line.partition(":")
            meta[k.strip()] = v.strip()
    body = text[m.end():].strip()
    if not body:
        raise ValueError(f"prompt 文件 {filename} 正文为空")
    if "name" not in meta or "version" not in meta:
        raise ValueError(f"prompt 文件 {filename} 元数据缺少 name/version")
    return PromptAsset(
        name=meta["name"],
        version=int(meta["version"]),
        description=meta.get("description", ""),
        body=body,
        filename=filename,
    )


@lru_cache(maxsize=None)
def get_prompt(name: str) -> PromptAsset:
    """按 name 加载 prompt 资产（进程内缓存）。"""
    path = PROMPT_DIR / f"{name}.md"
    if not path.exists():
        raise FileNotFoundError(f"prompt 资产不存在：{path}")
    return _parse(path.name, path.read_text(encoding="utf-8"))


def list_prompts() -> list[PromptAsset]:
    """列出全部 prompt 资产（按文件名排序）。"""
    assets = []
    for path in sorted(PROMPT_DIR.glob("*.md")):
        assets.append(get_prompt(path.stem))
    return assets
