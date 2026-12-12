"""Safe multi-format dataset loader with Excel bomb/cell-count guards."""

from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, status
import openpyxl
import pandas as pd

from app.core.config import get_settings

ALLOWED_EXTENSIONS = {"csv", "xlsx", "json", "tsv"}


def get_excel_sheets(file_path: Path) -> list[str]:
    settings = get_settings()
    try:
        wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
        sheets = list(wb.sheetnames)
        total_cells = 0
        for name in sheets:
            ws = wb[name]
            rows = ws.max_row or 0
            cols = ws.max_column or 0
            total_cells += rows * cols
            if total_cells > settings.MAX_EXCEL_CELLS:
                wb.close()
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Workbook exceeds configured maximum cell limit.",
                )
        wb.close()
        return sheets
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Malformed Excel workbook: {exc}",
        ) from exc


def load_dataframe(
    file_path: Path, file_format: str, sheet_name: str | None = None
) -> Tuple[pd.DataFrame, str | None]:
    """Load CSV, TSV, JSON, or XLSX into a Pandas DataFrame safely."""
    fmt = file_format.lower().lstrip(".")
    if fmt not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '.{fmt}'. Allowed: CSV, XLSX, JSON, TSV.",
        )

    try:
        if fmt == "csv":
            df = pd.read_csv(file_path, low_memory=False)
            used_sheet = None
        elif fmt == "tsv":
            df = pd.read_csv(file_path, sep="\t", low_memory=False)
            used_sheet = None
        elif fmt == "json":
            try:
                df = pd.read_json(file_path)
            except ValueError:
                df = pd.read_json(file_path, lines=True)
            used_sheet = None
        else:  # xlsx
            sheets = get_excel_sheets(file_path)
            if not sheets:
                raise HTTPException(status_code=400, detail="Excel file contains no sheets.")
            used_sheet = sheet_name if sheet_name in sheets else sheets[0]
            df = pd.read_excel(file_path, sheet_name=used_sheet, engine="openpyxl")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to parse {fmt.upper()} file: {exc}",
        ) from exc

    if df.empty or len(df.columns) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded dataset contains no rows or columns.",
        )

    # Normalize column names as clean strings
    df.columns = [str(c).strip() or f"column_{idx}" for idx, c in enumerate(df.columns)]
    return df, used_sheet
