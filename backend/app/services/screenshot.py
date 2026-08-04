import ctypes
from ctypes import wintypes
from datetime import datetime
from pathlib import Path
from PIL import Image
import mss

from ..database import SCREENSHOTS_DIR, get_connection


user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32


def get_active_window_info():
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None, None

    length = user32.GetWindowTextLengthW(hwnd)
    title = ""
    if length > 0:
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        title = buffer.value

    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))

    process_name = ""
    if pid.value:
        h_process = kernel32.OpenProcess(0x0410, False, pid.value)
        if h_process:
            buffer = ctypes.create_unicode_buffer(512)
            size = wintypes.DWORD(512)
            if kernel32.QueryFullProcessImageNameW(h_process, 0, buffer, ctypes.byref(size)):
                process_name = buffer.value
            kernel32.CloseHandle(h_process)

    return title, process_name


def capture_screenshot(save: bool = True):
    with mss.mss() as sct:
        monitor = sct.monitors[1]
        sct_img = sct.grab(monitor)
        img = Image.frombytes("RGB", sct_img.size, sct_img.rgb)

    window_title, process_name = get_active_window_info()
    now = datetime.now()
    timestamp = now.isoformat()
    image_path = None

    if save:
        filename = f"screenshot_{now.strftime('%Y%m%d_%H%M%S_%f')}.png"
        save_path = SCREENSHOTS_DIR / filename
        img.save(save_path, "PNG")
        image_path = str(save_path)

    record = {
        "timestamp": timestamp,
        "image_path": image_path,
        "window_title": window_title,
        "process_name": process_name,
        "vision_summary": None,
        "created_at": timestamp,
    }

    if save:
        with get_connection() as conn:
            cursor = conn.execute(
                """INSERT INTO screenshots
                   (timestamp, image_path, window_title, process_name, vision_summary, created_at)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (record["timestamp"], record["image_path"], record["window_title"],
                 record["process_name"], record["vision_summary"], record["created_at"]),
            )
            record["id"] = cursor.lastrowid

    return record, img


def get_recent_screenshots(limit: int = 3):
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM screenshots ORDER BY timestamp DESC LIMIT ?",
            (limit,)
        ).fetchall()
        return [dict(row) for row in rows]
