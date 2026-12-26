"""Temporary non-interactive strip behind the overlay for Hyprland recordings."""
import ctypes
import cairo
import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk

layer = ctypes.CDLL("libgtk-layer-shell.so.0")
w = Gtk.Window()
handle = ctypes.c_void_p(hash(w))
layer.gtk_layer_init_for_window(handle)
layer.gtk_layer_set_namespace(handle, b"sidekick-test-background")
layer.gtk_layer_set_layer(handle, 2)
layer.gtk_layer_set_keyboard_mode(handle, 0)
for edge in (0, 1, 3):
    layer.gtk_layer_set_anchor(handle, edge, True)
w.set_size_request(1, 192)
w.set_app_paintable(True)


def draw(widget, cr):
    cr.set_source_rgb(.125, .18, .26)
    cr.paint()
    cr.set_source_rgb(.18, .26, .34)
    for x in range(0, widget.get_allocated_width(), 80):
        cr.rectangle(x, 0, 1, 192)
    cr.rectangle(0, 156, widget.get_allocated_width(), 1)
    cr.fill()
    return True


w.connect("draw", draw)
w.realize()
w.input_shape_combine_region(cairo.Region())
w.show()
Gtk.main()
