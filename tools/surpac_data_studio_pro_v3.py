"""
SURPAC DATA STUDIO PRO v3  —  tema MineGeo
==========================================
Berdasarkan "Surpac Data Studio Pro v2" (Excel-like Edit) milik Darma Setiawan.
Struktur dan semua fitur v2 dipertahankan:
  Load TXT, Column Mapping (String/Northing/Easting/Elevasi/Deskripsi), edit sel ala Excel
  (klik dua kali, Tab -> kanan, Enter -> bawah, Esc batal), Fill Down Range/Full, Undo/Redo,
  Cari, Insert Above/Below, Duplicate, Delete, Move Up/Down, Cut/Copy/Paste, sortir kolom,
  menu klik kanan, status bar, Export CSV / STR.

Perubahan v3:
  * Tema gelap modern sama dengan MineGeo (warna, font, title bar gelap Windows 11).
  * Export .str sekarang menulis STR Surpac standar (baris header + axis, pemisah 0 antar
    string, END). Export .csv / .txt tetap format lama: String,Northing,Easting,Elevasi,Deskripsi.
  * Baris dengan Northing/Easting/Elevasi bukan angka ditandai merah (sesuai mapping).
  * Pemisah kolom TXT dideteksi otomatis (koma, titik koma, tab, spasi); file ANSI juga terbaca.
  * Sortir: klik pertama = naik (A-Z / kecil-besar), klik berikutnya = turun.
  * Undo hanya dicatat bila isi sel benar-benar berubah.
  * Bisa dijalankan dari MineGeo:  python surpac_data_studio_pro_v3.py [file.txt] --minegeo hasil.csv
    -> muncul tombol "Kirim ke MineGeo" yang menulis data ter-mapping lalu menutup jendela,
       dan MineGeo langsung mengimpornya menjadi layer.
"""
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
import argparse
import csv
import copy
import datetime
import os

# ===================== PALET MINEGEO =====================
BG = "#0b1220"
PANEL = "#111a2e"
PANEL2 = "#16213a"
BORDER = "#22304d"
TEXT = "#e2e8f0"
MUTED = "#8a9bb8"
ACCENT = "#2dd4bf"
ACCENT_HI = "#5eead4"
ACCENT2 = "#6366f1"
INK = "#042f2e"
HOVER = "#1c2a47"
DANGER = "#f43f5e"
WARN = "#f59e0b"
ROW_ALT = "#0f1829"
SEL = "#2b3370"
FONT = ("Segoe UI", 9)
FONT_B = ("Segoe UI", 9, "bold")
MONO = ("Consolas", 10)


def to_num(v):
    v = str(v).strip().replace(" ", "")
    if not v:
        return None
    if v.count(",") == 1 and "." not in v:
        v = v.replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return None


def apply_theme(root):
    root.configure(bg=PANEL)
    style = ttk.Style(root)
    style.theme_use("clam")
    style.configure(".", background=PANEL, foreground=TEXT, fieldbackground=PANEL2,
                    bordercolor=BORDER, lightcolor=PANEL2, darkcolor=PANEL2,
                    troughcolor=BG, font=FONT, focuscolor=ACCENT)
    style.configure("TFrame", background=PANEL)
    style.configure("Bar.TFrame", background=PANEL2)
    style.configure("TLabel", background=PANEL, foreground=TEXT)
    style.configure("Bar.TLabel", background=PANEL2, foreground=MUTED, font=FONT_B)
    style.configure("TButton", background=PANEL2, foreground=TEXT, bordercolor=BORDER,
                    lightcolor=PANEL2, darkcolor=PANEL2, padding=(10, 4), focusthickness=0)
    style.map("TButton",
              background=[("pressed", HOVER), ("active", HOVER)],
              foreground=[("active", ACCENT)],
              bordercolor=[("active", ACCENT)])
    style.configure("Accent.TButton", background=ACCENT, foreground=INK, bordercolor=ACCENT,
                    lightcolor=ACCENT, darkcolor=ACCENT, font=FONT_B)
    style.map("Accent.TButton", background=[("active", ACCENT_HI)], foreground=[("active", INK)],
              bordercolor=[("active", ACCENT_HI)])
    style.configure("Indigo.TButton", background=ACCENT2, foreground="white", bordercolor=ACCENT2,
                    lightcolor=ACCENT2, darkcolor=ACCENT2, font=FONT_B)
    style.map("Indigo.TButton", background=[("active", "#818cf8")], foreground=[("active", "white")])
    style.configure("Danger.TButton", background=PANEL2, foreground=TEXT)
    style.map("Danger.TButton", foreground=[("active", DANGER)], bordercolor=[("active", DANGER)],
              background=[("active", HOVER)])
    style.configure("Treeview", background=BG, fieldbackground=BG, foreground=TEXT,
                    rowheight=24, bordercolor=BORDER, font=MONO)
    style.map("Treeview", background=[("selected", SEL)], foreground=[("selected", "white")])
    style.configure("Treeview.Heading", background=PANEL2, foreground=ACCENT, relief="flat",
                    font=FONT_B, bordercolor=BORDER, padding=(4, 5))
    style.map("Treeview.Heading", background=[("active", HOVER)])
    style.configure("TCombobox", fieldbackground=PANEL2, background=PANEL2, foreground=TEXT,
                    arrowcolor=ACCENT, bordercolor=BORDER, padding=3)
    style.map("TCombobox", fieldbackground=[("readonly", PANEL2)], foreground=[("readonly", TEXT)],
              selectbackground=[("readonly", PANEL2)], selectforeground=[("readonly", TEXT)],
              bordercolor=[("focus", ACCENT)])
    root.option_add("*TCombobox*Listbox.background", PANEL2)
    root.option_add("*TCombobox*Listbox.foreground", TEXT)
    root.option_add("*TCombobox*Listbox.selectBackground", ACCENT2)
    root.option_add("*TCombobox*Listbox.selectForeground", "white")
    root.option_add("*TCombobox*Listbox.font", FONT)
    style.configure("TEntry", fieldbackground=PANEL2, foreground=TEXT, insertcolor=TEXT,
                    bordercolor=BORDER, padding=4)
    style.map("TEntry", bordercolor=[("focus", ACCENT)])
    for o in ("Vertical", "Horizontal"):
        style.configure(f"{o}.TScrollbar", background=PANEL2, troughcolor=BG, bordercolor=BG,
                        arrowcolor=MUTED, lightcolor=PANEL2, darkcolor=PANEL2)
        style.map(f"{o}.TScrollbar", background=[("active", HOVER)])
    style.configure("TLabelframe", background=PANEL, bordercolor=BORDER)
    style.configure("TLabelframe.Label", background=PANEL, foreground=ACCENT, font=FONT_B)


def dark_titlebar(root):
    """Title bar gelap di Windows 10/11 (diabaikan di OS lain)."""
    try:
        import ctypes
        root.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
        val = ctypes.c_int(1)
        for attr in (20, 19):
            if ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(val),
                                                         ctypes.sizeof(val)) == 0:
                break
    except Exception:
        pass


class SurpacDataStudio:
    def __init__(self, root, minegeo_out=None):
        self.root = root
        self.minegeo_out = minegeo_out
        self.file_path = None
        self.root.title("SURPAC DATA STUDIO PRO v3 — tema MineGeo")
        self.root.geometry("1450x880")
        self.root.minsize(980, 560)
        apply_theme(self.root)
        dark_titlebar(self.root)

        # ================= DATA =================
        self.raw_data = []
        self.columns = []
        self.sort_state = {}
        self.active_col = None

        # mapping
        self.map_vars = {}

        # undo redo
        self.undo_stack = []
        self.redo_stack = []

        # edit state
        self.edit_row = None
        self.edit_col = None

        # clipboard (row-level, Excel-like cut/copy/paste)
        self.clipboard_rows = []

        self.status_var = tk.StringVar(value="Baris: 0 | Kolom: 0 | Terpilih: 0")
        self.search_var = tk.StringVar()

        self.build_ui()
        self.bind_shortcuts()

    # ============================================================
    # UI CONSTRUCTION
    # ============================================================
    def _sep(self, parent):
        tk.Frame(parent, width=1, bg=BORDER).pack(side="left", fill="y", padx=8, pady=2)

    def build_ui(self):
        # -------- Header --------
        head = tk.Frame(self.root, bg=PANEL)
        head.pack(fill="x", padx=12, pady=(10, 4))
        tk.Label(head, text="▦", bg=PANEL, fg=ACCENT, font=("Segoe UI", 14, "bold")).pack(side="left")
        tk.Label(head, text=" Surpac Data Studio", bg=PANEL, fg=TEXT,
                 font=("Segoe UI", 12, "bold")).pack(side="left")
        self.file_label = tk.Label(head, text="  — belum ada file", bg=PANEL, fg=MUTED, font=FONT)
        self.file_label.pack(side="left")
        if self.minegeo_out:
            ttk.Button(head, text="Kirim ke MineGeo  ➜", style="Accent.TButton",
                       command=self.send_to_minegeo).pack(side="right")
            tk.Label(head, text="Dijalankan dari MineGeo  ", bg=PANEL, fg=MUTED,
                     font=FONT).pack(side="right")

        # -------- Toolbar row 1: file / export --------
        row1 = ttk.Frame(self.root, style="Bar.TFrame", padding=(10, 6))
        row1.pack(fill="x", padx=12, pady=(4, 0))

        ttk.Button(row1, text="Load TXT", command=self.load_file).pack(side="left")
        ttk.Button(row1, text="Export CSV / STR", style="Accent.TButton",
                   command=self.export_data).pack(side="left", padx=5)

        self._sep(row1)

        ttk.Button(row1, text="Fill Down Range", style="Indigo.TButton",
                   command=self.fill_down_range).pack(side="left", padx=3)
        ttk.Button(row1, text="Fill Down Full",
                   command=self.fill_down_full).pack(side="left", padx=3)

        self._sep(row1)

        ttk.Button(row1, text="↶ Undo (Ctrl+Z)", command=self.undo).pack(side="left", padx=3)
        ttk.Button(row1, text="↷ Redo (Ctrl+Y)", command=self.redo).pack(side="left", padx=3)

        self._sep(row1)

        # search bar
        ttk.Label(row1, text="Cari:", style="Bar.TLabel").pack(side="left")
        search_entry = ttk.Entry(row1, textvariable=self.search_var, width=22)
        search_entry.pack(side="left", padx=4)
        search_entry.bind("<Return>", lambda e: self.search_next())
        self.search_entry = search_entry
        ttk.Button(row1, text="Find Next (Ctrl+F)", command=self.search_next).pack(side="left")

        # -------- Toolbar row 2: row editing (Excel-like) --------
        row2 = ttk.Frame(self.root, style="Bar.TFrame", padding=(10, 6))
        row2.pack(fill="x", padx=12, pady=(1, 6))

        ttk.Label(row2, text="BARIS", style="Bar.TLabel").pack(side="left", padx=(0, 6))

        ttk.Button(row2, text="+ Insert Above",
                   command=lambda: self.insert_row("above")).pack(side="left", padx=3)
        ttk.Button(row2, text="+ Insert Below",
                   command=lambda: self.insert_row("below")).pack(side="left", padx=3)
        ttk.Button(row2, text="Duplicate", command=self.duplicate_rows).pack(side="left", padx=3)
        ttk.Button(row2, text="Delete Row(s) (Del)", style="Danger.TButton",
                   command=self.delete_rows).pack(side="left", padx=3)

        self._sep(row2)

        ttk.Button(row2, text="▲ Move Up", command=lambda: self.move_rows("up")).pack(side="left", padx=3)
        ttk.Button(row2, text="▼ Move Down", command=lambda: self.move_rows("down")).pack(side="left", padx=3)

        self._sep(row2)

        ttk.Button(row2, text="Cut (Ctrl+X)", command=self.cut_rows).pack(side="left", padx=3)
        ttk.Button(row2, text="Copy (Ctrl+C)", command=self.copy_rows).pack(side="left", padx=3)
        ttk.Button(row2, text="Paste (Ctrl+V)", command=self.paste_rows).pack(side="left", padx=3)

        # -------- Status bar (bottom) --------
        status_bar = tk.Label(self.root, textvariable=self.status_var, anchor="w",
                              bg=PANEL2, fg=MUTED, font=FONT, padx=12, pady=5)
        status_bar.pack(side="bottom", fill="x")

        # -------- Mapping --------
        self.map_frame = ttk.LabelFrame(self.root, text=" Column Mapping (Surpac Fields) ", padding=(10, 4))
        self.map_frame.pack(fill="x", padx=12, pady=(0, 6))

        # -------- Table --------
        frame = ttk.Frame(self.root)
        frame.pack(fill="both", expand=True, padx=12, pady=(0, 10))

        self.tree = ttk.Treeview(frame, show="headings", selectmode="extended")

        scroll_y = ttk.Scrollbar(frame, orient="vertical", command=self.tree.yview)
        scroll_x = ttk.Scrollbar(frame, orient="horizontal", command=self.tree.xview)
        self.tree.configure(yscrollcommand=scroll_y.set, xscrollcommand=scroll_x.set)

        scroll_y.pack(side="right", fill="y")
        scroll_x.pack(side="bottom", fill="x")
        self.tree.pack(fill="both", expand=True)

        self.tree.tag_configure("odd", background=ROW_ALT)
        self.tree.tag_configure("bad", foreground="#fb7185")

        self.tree.bind("<Button-1>", self.select_column)
        self.tree.bind("<Double-1>", self.start_edit)
        self.tree.bind("<Button-3>", self.show_context_menu)
        self.tree.bind("<<TreeviewSelect>>", lambda e: self.update_status())

        self.entry = tk.Entry(self.tree, bg=PANEL, fg=TEXT, insertbackground=TEXT, relief="flat",
                              font=MONO, highlightthickness=2, highlightcolor=ACCENT,
                              highlightbackground=ACCENT, selectbackground=ACCENT2,
                              selectforeground="white")
        self.entry.bind("<Return>", self.on_return)
        self.entry.bind("<Tab>", self.on_tab)
        self.entry.bind("<Escape>", lambda e: self.cancel_edit())
        self.entry.bind("<FocusOut>", lambda e: self.save_edit(e))

        # -------- Right-click context menu --------
        self.context_menu = tk.Menu(self.root, tearoff=0, bg=PANEL, fg=TEXT, bd=0,
                                    activebackground=HOVER, activeforeground=ACCENT,
                                    font=FONT, relief="flat")
        self.context_menu.add_command(label="Insert Row Above", command=lambda: self.insert_row("above"))
        self.context_menu.add_command(label="Insert Row Below", command=lambda: self.insert_row("below"))
        self.context_menu.add_command(label="Duplicate Row(s)", command=self.duplicate_rows)
        self.context_menu.add_separator()
        self.context_menu.add_command(label="Cut", accelerator="Ctrl+X", command=self.cut_rows)
        self.context_menu.add_command(label="Copy", accelerator="Ctrl+C", command=self.copy_rows)
        self.context_menu.add_command(label="Paste", accelerator="Ctrl+V", command=self.paste_rows)
        self.context_menu.add_separator()
        self.context_menu.add_command(label="Move Up", command=lambda: self.move_rows("up"))
        self.context_menu.add_command(label="Move Down", command=lambda: self.move_rows("down"))
        self.context_menu.add_separator()
        self.context_menu.add_command(label="Delete Row(s)", accelerator="Del", command=self.delete_rows)
        self.context_menu.add_separator()
        self.context_menu.add_command(label="Fill Down (Range)", command=self.fill_down_range)
        self.context_menu.add_command(label="Fill Down (Full)", command=self.fill_down_full)

    def bind_shortcuts(self):
        self.tree.bind("<Delete>", lambda e: self.delete_rows())
        self.root.bind("<Control-z>", lambda e: self.undo())
        self.root.bind("<Control-y>", lambda e: self.redo())
        self.root.bind("<Control-c>", lambda e: self.copy_rows())
        self.root.bind("<Control-x>", lambda e: self.cut_rows())
        self.root.bind("<Control-v>", lambda e: self.paste_rows())
        self.root.bind("<Control-a>", self.select_all)
        self.root.bind("<Control-f>", lambda e: (self.search_entry.focus(), "break"))

    # ============================================================
    # LOAD
    # ============================================================
    def load_file(self):
        file = filedialog.askopenfilename(filetypes=[("TXT / CSV", "*.txt *.csv *.dat"), ("Semua file", "*.*")])
        if not file:
            return
        self.load_path(file)

    def load_path(self, file):
        text = None
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                with open(file, "r", encoding=enc) as f:
                    text = f.read()
                break
            except UnicodeDecodeError:
                continue
            except OSError as e:
                messagebox.showerror("Error", str(e))
                return
        if text is None:
            messagebox.showerror("Error", "File tidak bisa dibaca")
            return

        lines = [ln for ln in text.splitlines() if ln.strip()]
        delim = ","
        try:
            delim = csv.Sniffer().sniff("\n".join(lines[:30]), delimiters=",;\t ").delimiter
        except csv.Error:
            pass

        self.raw_data.clear()
        if delim == " ":
            for ln in lines:
                self.raw_data.append(ln.split())
        else:
            for row in csv.reader(lines, delimiter=delim):
                self.raw_data.append([x.strip() for x in row])

        if not self.raw_data:
            messagebox.showwarning("Warning", "File kosong")
            return

        self.file_path = file
        self.file_label.config(text="  — " + os.path.basename(file))

        max_col = max(len(r) for r in self.raw_data)
        self.columns = [f"COL_{i+1}" for i in range(max_col)]

        self.undo_stack.clear()
        self.redo_stack.clear()
        self.clipboard_rows.clear()
        self.sort_state.clear()

        self.build_mapping()
        self.refresh()

    # ============================================================
    # MAPPING
    # ============================================================
    def build_mapping(self):
        for w in self.map_frame.winfo_children():
            w.destroy()

        fields = ["String", "Northing", "Easting", "Elevasi", "Deskripsi"]
        self.map_vars.clear()

        for i, f in enumerate(fields):
            ttk.Label(self.map_frame, text=f, foreground=MUTED).grid(row=0, column=i, sticky="w", padx=5)

            cb = ttk.Combobox(self.map_frame, values=self.columns,
                              state="readonly", width=15)
            cb.grid(row=1, column=i, padx=5, pady=3)

            if self.columns:
                cb.current(min(i, len(self.columns) - 1))
            cb.bind("<<ComboboxSelected>>", lambda e: self.refresh())

            self.map_vars[f] = cb

    def map_idx(self, name):
        cb = self.map_vars.get(name)
        return cb.current() if cb is not None else -1

    def row_is_bad(self, r):
        if not self.map_vars:
            return False
        for name in ("Northing", "Easting"):
            i = self.map_idx(name)
            if i < 0 or i >= len(r) or to_num(r[i]) is None:
                return True
        i = self.map_idx("Elevasi")
        if 0 <= i < len(r) and str(r[i]).strip() and to_num(r[i]) is None:
            return True
        return False

    # ============================================================
    # REFRESH / STATUS
    # ============================================================
    def refresh(self):
        self.tree.delete(*self.tree.get_children())

        display_cols = ["ROW"] + self.columns
        self.tree["columns"] = display_cols

        self.tree.heading("ROW", text="No")
        self.tree.column("ROW", width=56, anchor="center", stretch=False)

        mapped = {}
        for name in ("String", "Northing", "Easting", "Elevasi", "Deskripsi"):
            i = self.map_idx(name)
            if 0 <= i < len(self.columns):
                mapped.setdefault(i, []).append(name)

        for ci, c in enumerate(self.columns):
            arrow = {"asc": "  ▲", "desc": "  ▼"}.get(self.sort_state.get(c + "_shown"), "")
            label = c + (f"  ·  {'/'.join(mapped[ci])}" if ci in mapped else "") + arrow
            self.tree.heading(c, text=label, command=lambda _c=c: self.sort_column(_c))
            self.tree.column(c, width=140, anchor="center")

        self.bad_count = 0
        for i, row in enumerate(self.raw_data):
            row = row + [""] * (len(self.columns) - len(row))
            tags = ["odd"] if i % 2 else []
            if self.row_is_bad(row):
                tags.append("bad")
                self.bad_count += 1
            self.tree.insert("", "end", values=[i + 1] + row, tags=tags)

        self.update_status()

    def update_status(self, extra=""):
        total = len(self.raw_data)
        cols = len(self.columns)
        sel = len(self.tree.selection())
        msg = f"Baris: {total} | Kolom: {cols} | Terpilih: {sel}"
        bad = getattr(self, "bad_count", 0)
        msg += f" | Tidak valid (merah): {bad}" if bad else (" | Semua baris valid" if total else "")
        if extra:
            msg += f"  |  {extra}"
        self.status_var.set(msg)

    # ============================================================
    # SELECT COLUMN / SELECT ALL
    # ============================================================
    def select_column(self, event):
        col = self.tree.identify_column(event.x)
        if col and col != "#1":
            self.active_col = int(col.replace("#", "")) - 2

    def select_all(self, event=None):
        if isinstance(self.root.focus_get(), (tk.Entry, ttk.Entry)):
            return None
        self.tree.selection_set(self.tree.get_children())
        self.update_status()
        return "break"

    def select_row_index(self, idx):
        children = self.tree.get_children()
        if 0 <= idx < len(children):
            self.tree.selection_set(children[idx])
            self.tree.see(children[idx])

    def select_row_indices(self, idxs):
        children = self.tree.get_children()
        items = [children[i] for i in idxs if 0 <= i < len(children)]
        if items:
            self.tree.selection_set(items)
            self.tree.see(items[0])

    # ============================================================
    # HISTORY
    # ============================================================
    def save_state(self):
        self.undo_stack.append(copy.deepcopy(self.raw_data))
        if len(self.undo_stack) > 200:
            self.undo_stack.pop(0)
        self.redo_stack.clear()

    def undo(self):
        if not self.undo_stack:
            return
        self.redo_stack.append(copy.deepcopy(self.raw_data))
        self.raw_data = self.undo_stack.pop()
        self._clear_sort_marks()
        self.refresh()

    def redo(self):
        if not self.redo_stack:
            return
        self.undo_stack.append(copy.deepcopy(self.raw_data))
        self.raw_data = self.redo_stack.pop()
        self._clear_sort_marks()
        self.refresh()

    def _clear_sort_marks(self):
        for k in [k for k in self.sort_state if k.endswith("_shown")]:
            del self.sort_state[k]

    # ============================================================
    # SORT  (klik pertama = naik, berikutnya = turun)
    # ============================================================
    def sort_column(self, col):
        idx = self.columns.index(col)
        direction = self.sort_state.get(col, "asc")

        def key(v):
            v = str(v).strip()
            if v == "":
                return (2, 0)
            n = to_num(v)
            if n is not None:
                return (0, n)
            return (1, v.lower())

        self.save_state()
        rows = [(key(r[idx] if idx < len(r) else ""), r) for r in self.raw_data]
        # data kosong selalu di bawah, angka sebelum teks
        groups = {0: [], 1: [], 2: []}
        for k, r in rows:
            groups[k[0]].append((k[1], r))
        for g in (0, 1):
            groups[g].sort(key=lambda t: t[0], reverse=(direction == "desc"))
        self.raw_data = [r for g in (0, 1, 2) for _, r in groups[g]]

        for c in self.columns:
            self.sort_state.pop(c + "_shown", None)
        self.sort_state[col + "_shown"] = direction
        self.sort_state[col] = "desc" if direction == "asc" else "asc"
        self.refresh()

    # ============================================================
    # EDIT (Excel-like: Tab -> right, Enter -> down, Esc -> cancel)
    # ============================================================
    def start_edit(self, event):
        row = self.tree.identify_row(event.y)
        col = self.tree.identify_column(event.x)
        if not row or col == "#1":
            return
        self._begin_edit(row, col)

    def _begin_edit(self, row, col):
        bbox = self.tree.bbox(row, col)
        if not bbox:
            return
        self.edit_row = row
        self.edit_col = int(col.replace("#", "")) - 2

        x, y, w, h = bbox
        val = self.tree.set(row, col)

        self.entry.place(in_=self.tree, x=x, y=y, width=w, height=h)
        self.entry.delete(0, tk.END)
        self.entry.insert(0, val)
        self.entry.focus()
        self.entry.select_range(0, tk.END)

    def cancel_edit(self):
        self.edit_row = None
        self.edit_col = None
        self.entry.place_forget()
        self.tree.focus_set()

    def on_return(self, event):
        self.save_edit(event, move="down")
        return "break"

    def on_tab(self, event):
        self.save_edit(event, move="right")
        return "break"

    def save_edit(self, event=None, move=None):
        if self.edit_row is None:
            return

        val = self.entry.get().strip()
        idx = self.tree.index(self.edit_row)

        if len(self.raw_data[idx]) <= self.edit_col:
            self.raw_data[idx] += [""] * (self.edit_col + 1 - len(self.raw_data[idx]))

        if self.raw_data[idx][self.edit_col] != val:      # undo hanya bila berubah
            self.save_state()
            self.raw_data[idx][self.edit_col] = val
            self.tree.set(self.edit_row, self.columns[self.edit_col], val)
            bad = self.row_is_bad(self.raw_data[idx])
            tags = [t for t in self.tree.item(self.edit_row, "tags") if t != "bad"] + (["bad"] if bad else [])
            self.tree.item(self.edit_row, tags=tags)

        self.entry.place_forget()

        row, col = self.edit_row, self.edit_col
        self.edit_row = None
        self.edit_col = None

        if move == "right":
            self._move_edit(row, col, 0, 1)
        elif move == "down":
            self._move_edit(row, col, 1, 0)
        else:
            self.tree.focus_set()

    def _move_edit(self, row, col, drow, dcol):
        children = self.tree.get_children()
        idx = self.tree.index(row)
        new_idx = idx + drow
        new_col = col + dcol

        if new_col >= len(self.columns):
            new_col = 0
            new_idx += 1

        if 0 <= new_idx < len(children) and 0 <= new_col < len(self.columns):
            new_row = children[new_idx]
            col_id = f"#{new_col + 2}"
            self.tree.selection_set(new_row)
            self.tree.see(new_row)
            self.root.after_idle(lambda: self._begin_edit(new_row, col_id))

    # ============================================================
    # FILL RANGE / FULL
    # ============================================================
    def _set_cell(self, i, c, value):
        if len(self.raw_data[i]) <= c:
            self.raw_data[i] += [""] * (c + 1 - len(self.raw_data[i]))
        self.raw_data[i][c] = value

    def fill_down_range(self):
        selected = self.tree.selection()

        if not selected or self.active_col is None:
            messagebox.showwarning("Warning", "Pilih baris & kolom dulu")
            return

        self.save_state()

        rows = sorted([self.tree.index(i) for i in selected])
        start, end = rows[0], rows[-1]

        r0 = self.raw_data[start]
        value = r0[self.active_col] if self.active_col < len(r0) else ""

        for i in range(start, end + 1):
            self._set_cell(i, self.active_col, value)

        self.refresh()
        self.select_row_indices(list(range(start, end + 1)))

    def fill_down_full(self):
        selected = self.tree.selection()

        if not selected or self.active_col is None:
            messagebox.showwarning("Warning", "Pilih cell & kolom dulu")
            return

        self.save_state()

        start = min(self.tree.index(i) for i in selected)
        r0 = self.raw_data[start]
        value = r0[self.active_col] if self.active_col < len(r0) else ""

        for i in range(start, len(self.raw_data)):
            self._set_cell(i, self.active_col, value)

        self.refresh()

    # ============================================================
    # ROW EDITING TOOLS
    # ============================================================
    def insert_row(self, position="below"):
        self.save_state()

        selected = self.tree.selection()
        if selected:
            idxs = [self.tree.index(i) for i in selected]
            insert_at = (max(idxs) + 1) if position == "below" else min(idxs)
        else:
            insert_at = len(self.raw_data)

        new_row = [""] * max(len(self.columns), 1)
        self.raw_data.insert(insert_at, new_row)

        self.refresh()
        self.select_row_index(insert_at)

    def duplicate_rows(self):
        selected = self.tree.selection()
        if not selected:
            messagebox.showwarning("Warning", "Pilih baris yang ingin diduplikasi dulu")
            return

        self.save_state()

        idxs = sorted([self.tree.index(i) for i in selected])
        offset = 0
        new_idxs = []
        for i in idxs:
            pos = i + offset
            row_copy = copy.deepcopy(self.raw_data[pos])
            self.raw_data.insert(pos + 1, row_copy)
            new_idxs.append(pos + 1)
            offset += 1

        self.refresh()
        self.select_row_indices(new_idxs)

    def delete_rows(self):
        selected = self.tree.selection()
        if not selected:
            messagebox.showwarning("Warning", "Pilih baris yang ingin dihapus dulu")
            return

        if not messagebox.askyesno("Konfirmasi", f"Hapus {len(selected)} baris terpilih? Aksi ini bisa di-Undo."):
            return

        self.save_state()

        idxs = sorted([self.tree.index(i) for i in selected], reverse=True)
        for i in idxs:
            del self.raw_data[i]

        self.refresh()
        if self.raw_data:
            self.select_row_index(min(idxs[-1], len(self.raw_data) - 1))

    def move_rows(self, direction):
        selected = self.tree.selection()
        if not selected:
            messagebox.showwarning("Warning", "Pilih baris dulu")
            return

        idxs = sorted([self.tree.index(i) for i in selected])

        if direction == "up" and idxs[0] == 0:
            return
        if direction == "down" and idxs[-1] == len(self.raw_data) - 1:
            return

        self.save_state()

        if direction == "up":
            for i in idxs:
                self.raw_data[i - 1], self.raw_data[i] = self.raw_data[i], self.raw_data[i - 1]
            new_idxs = [i - 1 for i in idxs]
        else:
            for i in reversed(idxs):
                self.raw_data[i + 1], self.raw_data[i] = self.raw_data[i], self.raw_data[i + 1]
            new_idxs = [i + 1 for i in idxs]

        self.refresh()
        self.select_row_indices(new_idxs)

    # ============================================================
    # CUT / COPY / PASTE (row-level, Excel-like)
    # ============================================================
    def _focus_in_entry(self):
        return isinstance(self.root.focus_get(), (tk.Entry, ttk.Entry))

    def copy_rows(self):
        if self._focus_in_entry():
            return
        selected = self.tree.selection()
        if not selected:
            return
        idxs = sorted([self.tree.index(i) for i in selected])
        self.clipboard_rows = [copy.deepcopy(self.raw_data[i]) for i in idxs]
        # juga ke clipboard Windows (bisa ditempel ke Excel)
        try:
            self.root.clipboard_clear()
            self.root.clipboard_append("\n".join("\t".join(r) for r in self.clipboard_rows))
        except tk.TclError:
            pass
        self.update_status(f"{len(idxs)} baris disalin (copy)")

    def cut_rows(self):
        if self._focus_in_entry():
            return
        selected = self.tree.selection()
        if not selected:
            return

        idxs = sorted([self.tree.index(i) for i in selected])
        self.clipboard_rows = [copy.deepcopy(self.raw_data[i]) for i in idxs]

        self.save_state()
        for i in sorted(idxs, reverse=True):
            del self.raw_data[i]

        self.refresh()
        self.update_status(f"{len(idxs)} baris dipotong (cut)")

    def paste_rows(self):
        if self._focus_in_entry():
            return
        if not self.clipboard_rows:
            messagebox.showinfo("Info", "Clipboard kosong, copy/cut baris dulu")
            return

        self.save_state()

        selected = self.tree.selection()
        insert_at = (max(self.tree.index(i) for i in selected) + 1) if selected else len(self.raw_data)

        for offset, row in enumerate(self.clipboard_rows):
            padded = copy.deepcopy(row)
            if len(padded) < len(self.columns):
                padded += [""] * (len(self.columns) - len(padded))
            self.raw_data.insert(insert_at + offset, padded)

        self.refresh()
        self.select_row_indices(list(range(insert_at, insert_at + len(self.clipboard_rows))))

    # ============================================================
    # CONTEXT MENU
    # ============================================================
    def show_context_menu(self, event):
        row = self.tree.identify_row(event.y)
        if row and row not in self.tree.selection():
            self.tree.selection_set(row)

        col = self.tree.identify_column(event.x)
        if col and col != "#1":
            self.active_col = int(col.replace("#", "")) - 2

        self.update_status()
        self.context_menu.tk_popup(event.x_root, event.y_root)

    # ============================================================
    # SEARCH
    # ============================================================
    def search_next(self):
        query = self.search_var.get().strip().lower()
        if not query:
            return

        children = self.tree.get_children()
        if not children:
            return

        start = 0
        current_sel = self.tree.selection()
        if current_sel:
            try:
                start = self.tree.index(current_sel[-1]) + 1
            except Exception:
                start = 0

        n = len(children)
        for offset in range(n):
            idx = (start + offset) % n
            values = self.tree.item(children[idx], "values")[1:]
            if any(query in str(v).lower() for v in values):
                self.tree.selection_set(children[idx])
                self.tree.see(children[idx])
                self.update_status(f"Ditemukan di baris {idx + 1}")
                return

        messagebox.showinfo("Cari", "Tidak ditemukan")

    # ============================================================
    # EXPORT
    #   .str        -> STR Surpac standar (header, axis, pemisah 0, END)
    #   .csv / .txt -> format lama: String,Northing,Easting,Elevasi,Deskripsi (koma)
    # ============================================================
    def mapped_rows(self):
        i_s, i_n, i_e, i_el, i_d = (self.map_idx(k) for k in ("String", "Northing", "Easting", "Elevasi", "Deskripsi"))
        out = []
        for r in self.raw_data:
            r = r + [""] * 10
            out.append([str(r[i]).strip().replace(",", "_") if i >= 0 else "" for i in (i_s, i_n, i_e, i_el, i_d)])
        return out

    def write_csv(self, file, rows):
        with open(file, "w", encoding="utf-8", newline="") as f:
            for r in rows:
                f.write(",".join(r) + "\n")

    def write_surpac_str(self, file, rows):
        name = os.path.splitext(os.path.basename(file))[0]
        date = datetime.date.today().strftime("%d-%b-%y")
        written = skipped = 0
        with open(file, "w", encoding="utf-8", newline="") as f:
            f.write(f"{name},{date},,Surpac Data Studio v3\r\n")
            f.write("0,           0.000,           0.000,           0.000,           0.000,           0.000,           0.000\r\n")
            prev = None
            for s, n, e, z, d in rows:
                sn, y, x = to_num(s), to_num(n), to_num(e)
                zz = to_num(z) if str(z).strip() else 0.0
                if sn is None or y is None or x is None or zz is None or sn < 1 or sn > 32000:
                    skipped += 1
                    continue
                sn = int(sn)
                if prev is not None and sn != prev:
                    f.write("0, 0.000, 0.000, 0.000,\r\n")
                f.write(f"{sn}, {y:.3f}, {x:.3f}, {zz:.3f}" + (f", {d}" if d else "") + "\r\n")
                prev = sn
                written += 1
            f.write("0, 0.000, 0.000, 0.000,\r\n")
            f.write("0, 0.000, 0.000, 0.000, END\r\n")
        return written, skipped

    def export_data(self):
        if not self.raw_data:
            messagebox.showwarning("Warning", "Belum ada data untuk di-export")
            return

        file = filedialog.asksaveasfilename(
            defaultextension=".str",
            filetypes=[("Surpac STR (standar)", "*.str"), ("CSV koma (format lama)", "*.csv"), ("TXT koma", "*.txt")]
        )
        if not file:
            return

        try:
            rows = self.mapped_rows()
            if file.lower().endswith(".str"):
                w, s = self.write_surpac_str(file, rows)
                msg = f"STR Surpac berhasil: {w} titik"
                if s:
                    msg += f"\n{s} baris dilewati (nomor string bukan 1–32000 atau koordinat bukan angka)"
                messagebox.showinfo("Success", msg)
            else:
                self.write_csv(file, rows)
                messagebox.showinfo("Success", "Export CSV berhasil")

        except Exception as e:
            messagebox.showerror("Error", str(e))

    # ============================================================
    # KIRIM KE MINEGEO
    # ============================================================
    def send_to_minegeo(self):
        if self.edit_row is not None:
            self.save_edit()
        if not self.raw_data:
            messagebox.showwarning("Warning", "Belum ada data untuk dikirim")
            return
        bad = sum(1 for r in self.raw_data if self.row_is_bad(r))
        if bad and not messagebox.askyesno(
                "Baris tidak valid",
                f"{bad} baris (merah) punya Northing/Easting/Elevasi bukan angka dan akan dilewati MineGeo.\nTetap kirim?"):
            return
        try:
            self.write_csv(self.minegeo_out, self.mapped_rows())
        except Exception as e:
            messagebox.showerror("Error", str(e))
            return
        self.root.destroy()


def main():
    ap = argparse.ArgumentParser(description="Surpac Data Studio Pro v3 (tema MineGeo)")
    ap.add_argument("input", nargs="?", help="file TXT/CSV yang langsung dibuka")
    ap.add_argument("--minegeo", dest="minegeo_out", help="file hasil untuk diimpor MineGeo")
    args = ap.parse_args()

    root = tk.Tk()
    app = SurpacDataStudio(root, minegeo_out=args.minegeo_out)
    if args.input and os.path.isfile(args.input):
        root.after(50, lambda: app.load_path(args.input))
    root.mainloop()


if __name__ == "__main__":
    main()
