class VisionError(Exception):
    """利用者に返す誤り（ID が違う、上限を超えた、など）。MCP では ToolError にする。"""
