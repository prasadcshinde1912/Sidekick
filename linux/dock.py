"""Optional Wayland layer surface. stdin: 8 byte header + square RGBA8 frames."""
import ctypes
import cairo
import os
import json
import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gtk, Gdk, GLib, GdkPixbuf

layer = ctypes.CDLL("libgtk-layer-shell.so.0")
if not layer.gtk_layer_is_supported():
    raise SystemExit("Layer shell unavailable")

window = Gtk.Window()
ptr = ctypes.c_void_p(hash(window))  # PyGObject's native GtkWindow pointer
window.set_visual(window.get_screen().get_rgba_visual())
window.set_app_paintable(True)
window.set_accept_focus(False)
window.set_decorated(False)
layer.gtk_layer_init_for_window(ptr)
layer.gtk_layer_set_namespace(ptr, b"sidekick")
layer.gtk_layer_set_layer(ptr, 2)  # TOP, below lock screens and system overlays
layer.gtk_layer_set_keyboard_mode(ptr, 0)
RIGHT, BOTTOM = 1, 3
for edge, margin in [(RIGHT, 32), (BOTTOM, 24)]:
    layer.gtk_layer_set_anchor(ptr, edge, True)
    layer.gtk_layer_set_margin(ptr, edge, margin)

surface = None
previous = None
width = 0
drag = None
last_motion = None
moved = False
pending = bytearray()
popup = Gtk.Window()
popup.set_visual(popup.get_screen().get_rgba_visual())
popup.set_app_paintable(True)
popup.set_decorated(False)
popup_ptr = ctypes.c_void_p(hash(popup))
layer.gtk_layer_init_for_window(popup_ptr)
layer.gtk_layer_set_namespace(popup_ptr, b"sidekick-actions")
layer.gtk_layer_set_layer(popup_ptr, 3)
layer.gtk_layer_set_keyboard_mode(popup_ptr, 2)  # on demand
for edge in (RIGHT, BOTTOM):
    layer.gtk_layer_set_anchor(popup_ptr, edge, True)
panel_surface = None
panel_mode = 0
opened = 0
saved_margin = None
resize = None
fixed_edges = ""
panel_area = None


def draw_panel(widget, cr):
    cr.set_operator(cairo.OPERATOR_SOURCE)
    cr.set_source_surface(panel_surface)
    cr.paint()
    return True


def panel(mode, w, h, frame):
    global panel_surface, panel_mode, saved_margin, opened, resize, fixed_edges, panel_area
    if not mode:
        resize = None
        fixed_edges = ""
        panel_mode = 0
        popup.hide()
        popup.unrealize()
        if saved_margin:
            for edge, value in zip((RIGHT, BOTTOM), saved_margin):
                layer.gtk_layer_set_margin(ptr, edge, value)
            saved_margin = None
        return
    if mode != panel_mode:
        opened = GLib.get_monotonic_time()
        monitor = window.get_display().get_monitor_at_window(window.get_window()) if window.get_realized() else window.get_display().get_monitor(0)
        layer.gtk_layer_set_monitor(popup_ptr, ctypes.c_void_p(hash(monitor)))
        a = monitor.get_geometry()
        panel_area = a
        n = previous[0] if previous else 110
        right, bottom = (layer.gtk_layer_get_margin(ptr, edge) for edge in (RIGHT, BOTTOM))
        px = right-(w-n)//2 if mode == 1 else (right+n+8 if right <= (a.width-n)//2 else right-w-8)
        px = max(0, min(px, a.width-w))
        py = max(0, min(bottom-(h-n)//2, a.height-h))
        layer.gtk_layer_set_margin(popup_ptr, RIGHT, px)
        layer.gtk_layer_set_margin(popup_ptr, BOTTOM, py)
        if mode == 1:
            saved_margin = right, bottom
            layer.gtk_layer_set_margin(ptr, RIGHT, px+(w-n)//2)
            layer.gtk_layer_set_margin(ptr, BOTTOM, py+(h-n)//2)
        popup.set_size_request(w, h)
        popup.resize(w, h)
        panel_mode = mode
    elif mode == 2 and (w, h) != (panel_surface.get_width(), panel_surface.get_height()):
        # Preserve the opposite edge even when the drag changes the surface origin.
        for edge, old, size, limit, fixed in (
                (RIGHT, panel_surface.get_width(), w, panel_area.width, "e"),
                (BOTTOM, panel_surface.get_height(), h, panel_area.height, "s")):
            margin = layer.gtk_layer_get_margin(popup_ptr, edge)
            if fixed in fixed_edges:
                margin += old-size
            layer.gtk_layer_set_margin(popup_ptr, edge, max(0, min(limit-size, margin)))
        popup.set_size_request(w, h)
        popup.resize(w, h)
    panel_surface = cairo.ImageSurface.create_for_data(frame, cairo.FORMAT_ARGB32, w, h)
    popup.realize()
    popup.input_shape_combine_region(Gdk.cairo_region_create_from_surface(panel_surface))
    popup.show()
    popup.queue_draw()


def forward(**event):
    print("input", json.dumps(event, separators=(',', ':')), flush=True)
    return True


def key(widget, event):
    name = Gdk.keyval_name(event.keyval)
    down = event.type == Gdk.EventType.KEY_PRESS
    if event.state & Gdk.ModifierType.CONTROL_MASK:
        edit = {"a":"selectAll", "v":"paste", "c":"copy"}.get(name)
        if edit:
            return forward(edit=edit) if down else True
        return True
    code = {"Return":"Enter","KP_Enter":"Enter","BackSpace":"Backspace","ISO_Left_Tab":"Tab",
            "space":"Space"}.get(name, name)
    char = Gdk.keyval_to_unicode(event.keyval)
    if char >= 32 and char != 127 and not (char == 32 and panel_mode == 1):
        return forward(text=chr(char)) if down else True
    if code in ("Enter","Backspace","Tab","Escape","Space","Left","Right","Up","Down","Delete","Home","End"):
        return forward(type="keyDown" if down else "keyUp", keyCode=code,
                       modifiers=["shift"] if event.state & Gdk.ModifierType.SHIFT_MASK else [])
    return True


def mouse(widget, event, kind):
    global resize, fixed_edges
    x, y = round(event.x), round(event.y)
    if panel_mode == 2 and kind != "mouseWheel":
        w, h = panel_surface.get_width(), panel_surface.get_height()
        right = layer.gtk_layer_get_margin(popup_ptr, RIGHT)
        bottom = layer.gtk_layer_get_margin(popup_ptr, BOTTOM)
        # Pointer coordinates relative to the output, not the resizing window.
        px, py = x-w-right, y-h-bottom
        corner = min(x, w-x, y, h-y) <= 16
        limit = 24 if corner else 16
        edge = (("n" if y <= limit else "s" if h-y <= limit else "") +
                ("w" if x <= limit else "e" if w-x <= limit else "")) if corner else ""
        if kind == "mouseDown" and edge and event.button == 1:
            fixed_edges = edge
            resize = (px, py, w, h, right, bottom)
            return True
        if resize:
            # Wayland button releases carry no new pointer coordinates. GTK
            # reuses the last local position, which may predate the new origin.
            if kind == "mouseUp":
                resize = None
                return True
            ox, oy, ow, oh, r, b = resize
            dx, dy = px-ox, py-oy
            nw, nh = ow, oh
            if "w" in fixed_edges:
                nw = min(panel_area.width-r, ow-dx)
            elif "e" in fixed_edges:
                nw = min(ow+r, ow+dx)
            if "n" in fixed_edges:
                nh = min(panel_area.height-b, oh-dy)
            elif "s" in fixed_edges:
                nh = min(oh+b, oh+dy)
            print("resize", nw, nh, flush=True)
            return True
        if kind == "mouseMove":
            cursor = Gdk.Cursor.new_from_name(widget.get_display(), edge+"-resize") if edge else None
            widget.get_window().set_cursor(cursor)
    if kind == "mouseWheel":
        dy = -event.delta_y*45 if event.direction == Gdk.ScrollDirection.SMOOTH else (60 if event.direction == Gdk.ScrollDirection.UP else -60)
        return forward(type=kind, x=x, y=y, deltaY=round(dy), deltaX=0)
    return forward(type=kind, x=x, y=y, button="left", clickCount=1)


popup.add_events(Gdk.EventMask.BUTTON_PRESS_MASK | Gdk.EventMask.BUTTON_RELEASE_MASK |
                 Gdk.EventMask.POINTER_MOTION_MASK | Gdk.EventMask.SCROLL_MASK)
popup.connect("draw", draw_panel)
def lost_focus(*_):
    # Follow-mouse compositors move focus through the holes in the wheel.
    # Only chat uses blur dismissal, including delayed callbacks.
    if panel_mode == 2 and popup.get_visible() and GLib.get_monotonic_time()-opened > 200000:
        GLib.timeout_add(80, dismiss_unfocused, opened)
    return False


def dismiss_unfocused(old):
    if panel_mode == 2 and not resize and not popup.has_toplevel_focus() and old == opened:
        print("chat-blur", flush=True)
    return False


popup.connect("focus-out-event", lost_focus)
popup.connect("key-press-event", key)
popup.connect("key-release-event", key)
for event_name, kind in [("button-press-event","mouseDown"),("button-release-event","mouseUp"),
                         ("motion-notify-event","mouseMove"),("scroll-event","mouseWheel")]:
    popup.connect(event_name, mouse, kind)


def draw(widget, cr):
    cr.set_operator(cairo.OPERATOR_SOURCE)
    cr.set_source_surface(surface)
    cr.paint()
    return True


def render(n, index, through, right, data):
    global surface, previous, drag, width
    if not n:
        release(window, None)
        window.hide()
        return
    if previous != (n, index):
        display = window.get_display()
        monitor = display.get_monitor(index - 1) if 0 < index <= display.get_n_monitors() else None
        layer.gtk_layer_set_monitor(ptr, ctypes.c_void_p(hash(monitor) if monitor else 0))
        window.set_size_request(n, n)
        window.resize(n, n)
        previous = (n, index)
        area = (monitor or display.get_monitor(0)).get_geometry()
        width = area.width
        print("width", width, flush=True)
        bottom = layer.gtk_layer_get_margin(ptr, BOTTOM)
        layer.gtk_layer_set_margin(ptr, BOTTOM, max(0, min(bottom, area.height-n)))
    if through and drag is not None:
        release(window, None)
    right = min(right, max(0, width-n))
    if not saved_margin and drag is None and right != layer.gtk_layer_get_margin(ptr, RIGHT):
        layer.gtk_layer_set_margin(ptr, RIGHT, right)
    image = GdkPixbuf.Pixbuf.new_from_bytes(GLib.Bytes.new(data), GdkPixbuf.Colorspace.RGB,
                                            True, 8, n, n, 4*n)
    surface = Gdk.cairo_surface_create_from_pixbuf(image, 1, None)
    window.realize()
    region = cairo.Region() if through else Gdk.cairo_region_create_from_surface(surface)
    window.input_shape_combine_region(region)
    window.show()
    window.queue_draw()


def read_frame(fd, flags):
    data = os.read(fd, 65536)
    if not data:
        Gtk.main_quit()
        return False
    pending.extend(data)
    while len(pending) >= 8:
        n, index, through = pending[:3]
        if n == 255:
            w = int.from_bytes(pending[2:4], "little")
            h = int.from_bytes(pending[4:6], "little")
            length = 8 + (w*h*4 if index else 0)
            if len(pending) < length:
                break
            panel(index, w, h, pending[8:length])
            del pending[:length]
            continue
        length = 8 + n*n*4
        if len(pending) < length:
            break
        render(n, index, through, int.from_bytes(pending[4:8], "little"), bytes(pending[8:length]))
        del pending[:length]
    return True


def press(widget, event):
    global drag, last_motion, moved
    # Consume handled presses: GTK may propagate a press twice on a toplevel.
    if event.type != Gdk.EventType.BUTTON_PRESS:
        return True
    if panel_mode == 1 and event.button == 1:
        print("chat", flush=True)
        return True
    if event.button == 1:
        last_motion = None
        moved = False
        drag = event.x, event.y
        print("drag", flush=True)
    elif event.button == 3:
        print("wheel", flush=True)
    return True


def motion(widget, event):
    global last_motion, moved
    # GTK can propagate the same motion twice before the margin commit.
    if drag is None or event.time == last_motion:
        return
    last_motion = event.time
    if not moved and abs(event.x-drag[0])+abs(event.y-drag[1]) < 5:
        return True
    moved = True
    area = window.get_display().get_monitor_at_window(window.get_window()).get_geometry()
    for edge, delta, span in [(RIGHT, drag[0]-event.x, area.width),
                              (BOTTOM, drag[1]-event.y, area.height)]:
        margin = layer.gtk_layer_get_margin(ptr, edge) + round(delta)
        layer.gtk_layer_set_margin(ptr, edge, max(0, min(span-previous[0], margin)))


def release(widget, event):
    global drag
    if drag is not None:
        drag = None
        print("drop", layer.gtk_layer_get_margin(ptr, RIGHT), flush=True)
        if event is not None and not moved:
            print("chat", flush=True)


window.add_events(Gdk.EventMask.BUTTON_PRESS_MASK | Gdk.EventMask.BUTTON_RELEASE_MASK |
                  Gdk.EventMask.POINTER_MOTION_MASK)
window.connect("draw", draw)
window.connect("button-press-event", press)
window.connect("button-release-event", release)
window.connect("motion-notify-event", motion)
GLib.io_add_watch(0, GLib.IO_IN | GLib.IO_HUP, read_frame)
Gtk.main()
