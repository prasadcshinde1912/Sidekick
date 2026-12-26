"""Only for the isolated Xephyr test display."""
import ctypes as c
import os
import sys
import time

if os.environ["DISPLAY"] != ":89" or os.getenv("WAYLAND_DISPLAY"):
    raise SystemExit("Requires nested test display :89")
x, y, overlay = map(int, sys.argv[1:])
xlib = c.CDLL("libX11.so.6")
test = c.CDLL("libXtst.so.6")
xlib.XOpenDisplay.restype = c.c_void_p
d = c.c_void_p(xlib.XOpenDisplay(None))
# Xephyr has no window manager to honor the above hint.
xlib.XRaiseWindow(d, overlay)


def send(fn, *args):
    fn(d, *args, 0)
    xlib.XFlush(d)
    time.sleep(0.18)


for pos in (3, 55):
    send(test.XTestFakeMotionEvent, 0, x + pos, y + pos)
    send(test.XTestFakeButtonEvent, 1, 1)
    if pos == 55:
        send(test.XTestFakeMotionEvent, 0, x - 5, y + pos)
    send(test.XTestFakeButtonEvent, 1, 0)
