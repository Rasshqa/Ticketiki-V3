"use client";

import { useState } from "react";
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  Save,
  Globe,
  CheckCircle2,
} from "lucide-react";
import type { PageBlock, PageSeoMeta, PageThemeConfig } from "@/db/schema";

const BLOCK_CATALOG: Array<{
  type: PageBlock["type"];
  label: string;
  defaultData: Record<string, unknown>;
}> = [
  {
    type: "hero",
    label: "Hero Banner",
    defaultData: {
      headline: "Judul Event Anda",
      subheadline: "Deskripsi singkat daya tarik acara.",
      ctaLabel: "Pilih Tiket Sekarang",
    },
  },
  {
    type: "countdown",
    label: "Countdown Timer",
    defaultData: { label: "Menuju Hari Acara" },
  },
  {
    type: "lineup",
    label: "Lineup / Speakers",
    defaultData: {
      title: "Pembicara & Penampil",
      items: [{ name: "Nama Pembicara", role: "Keynote Speaker" }],
    },
  },
  {
    type: "rundown",
    label: "Rundown Acara",
    defaultData: {
      title: "Jadwal Sesi",
      items: [{ time: "19:00 WIB", title: "Open Gate", detail: "Lobby Utama" }],
    },
  },
  {
    type: "seating_embed",
    label: "Interactive Seating Map",
    defaultData: { title: "Pilih Kursi & Zona Venue" },
  },
  {
    type: "pricing",
    label: "Ticket Pricing Table",
    defaultData: { title: "Daftar Harga Tiket" },
  },
  {
    type: "faq",
    label: "FAQ Event",
    defaultData: {
      title: "Pertanyaan Kehadiran",
      items: [
        {
          question: "Kapan gate dibuka?",
          answer: "Gate dibuka 60 menit sebelum acara dimulai.",
        },
      ],
    },
  },
  {
    type: "sponsors",
    label: "Sponsor & Mitra",
    defaultData: {
      title: "Mitra Acara",
      items: [{ name: "Nama Sponsor", tier: "Official Partner" }],
    },
  },
  {
    type: "location",
    label: "Lokasi & Alamat",
    defaultData: { venue: "Nama Gedung", address: "Alamat lengkap venue" },
  },
  {
    type: "custom_html",
    label: "Custom HTML / CSS (Sanitized)",
    defaultData: {
      html: "<div class='promo-box'><h3>Catatan Tambahan</h3><p>Dress code: Smart Casual.</p></div>",
      css: ".promo-box { padding: 16px; border-left: 4px solid #6E1D2B; }",
    },
  },
];

interface PageBuilderEditorProps {
  eventId: string;
  eventSlug: string;
  initialBlocks: PageBlock[];
  initialTheme: PageThemeConfig;
  initialSeo: PageSeoMeta;
  initialPublished: boolean;
}

export function PageBuilderEditor({
  eventId,
  eventSlug,
  initialBlocks,
  initialTheme,
  initialSeo,
  initialPublished,
}: PageBuilderEditorProps) {
  const [blocks, setBlocks] = useState<PageBlock[]>(initialBlocks);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialBlocks[0]?.id ?? null
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [theme, setTheme] = useState<PageThemeConfig>({
    primaryColor: initialTheme.primaryColor || "#6E1D2B",
    accentColor: initialTheme.accentColor || "#E8B13C",
    showPinstripe: initialTheme.showPinstripe !== false,
  });
  const [seo, setSeo] = useState<PageSeoMeta>({
    title: initialSeo.title || "",
    description: initialSeo.description || "",
  });
  const [isPublished, setIsPublished] = useState(initialPublished);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedBlock = blocks.find((b) => b.id === selectedId) ?? null;

  function addBlock(entry: (typeof BLOCK_CATALOG)[number]) {
    const newBlock: PageBlock = {
      id: `blk-${entry.type}-${Date.now().toString(36)}`,
      type: entry.type,
      data: structuredClone(entry.defaultData),
    };
    setBlocks((prev) => [...prev, newBlock]);
    setSelectedId(newBlock.id);
  }

  function moveBlock(index: number, delta: number) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= blocks.length) return;
    setBlocks((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      if (moved) copy.splice(nextIdx, 0, moved);
      return copy;
    });
  }

  function handleDrop(targetIdx: number) {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      return;
    }
    setBlocks((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(dragIndex, 1);
      if (moved) copy.splice(targetIdx, 0, moved);
      return copy;
    });
    setDragIndex(null);
  }

  function removeBlock(id: string) {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  function updateBlockField(id: string, key: string, value: unknown) {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === id ? { ...b, data: { ...b.data, [key]: value } } : b
      )
    );
  }

  async function save(publish: boolean) {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/page`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blocks,
          themeConfig: theme,
          seoMeta: seo,
          publish,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal menyimpan halaman event.");
        return;
      }
      if (publish) setIsPublished(true);
      setStatusMsg(
        publish
          ? "Halaman event dipublish & cache ISR telah di-revalidate."
          : "Draft halaman event tersimpan."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">
            Visual Drag-and-Drop Page Builder
          </h2>
          <p className="text-xs text-text-secondary">
            Seret blok atau gunakan tombol panah keyboard untuk mengatur urutan. Blok Custom HTML otomatis disanitasi terhadap XSS.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/e/${eventSlug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-alt px-3.5 text-xs font-semibold text-text-primary hover:border-brand-maroon"
          >
            <Globe className="h-3.5 w-3.5" />
            Pratinjau Halaman
          </a>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(false)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-brand-maroon bg-surface px-4 text-xs font-semibold text-brand-maroon hover:bg-surface-alt disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(true)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-maroon px-4 text-xs font-bold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {isPublished ? "Publish Perubahan" : "Publish Halaman"}
          </button>
        </div>
      </div>

      {statusMsg ? (
        <div className="rounded-xl border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          {statusMsg}
        </div>
      ) : null}
      {errorMsg ? (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Block Palette */}
        <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-4 lg:col-span-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Tambah Blok
          </h3>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {BLOCK_CATALOG.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => addBlock(item)}
                className="flex min-h-10 items-center justify-between rounded-xl border border-border-subtle bg-surface-alt px-3 py-2 text-left text-xs font-semibold text-text-primary transition-colors hover:border-brand-maroon"
              >
                <span>{item.label}</span>
                <Plus className="h-3.5 w-3.5 shrink-0 text-brand-maroon" />
              </button>
            ))}
          </div>

          <div className="border-t border-border-subtle pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Tema & SEO
            </h3>
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="block">
                <span className="text-text-secondary">Warna Primer Hero</span>
                <input
                  type="color"
                  value={theme.primaryColor || "#6E1D2B"}
                  onChange={(e) =>
                    setTheme((t) => ({ ...t, primaryColor: e.target.value }))
                  }
                  className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-border-subtle bg-surface-alt p-1"
                />
              </label>
              <label className="flex items-center gap-2 text-text-primary">
                <input
                  type="checkbox"
                  checked={theme.showPinstripe !== false}
                  onChange={(e) =>
                    setTheme((t) => ({ ...t, showPinstripe: e.target.checked }))
                  }
                  className="h-4 w-4 accent-brand-maroon"
                />
                <span>Aktifkan pola Maroon Pinstripe</span>
              </label>
              <label className="block">
                <span className="text-text-secondary">SEO Title</span>
                <input
                  type="text"
                  value={seo.title || ""}
                  onChange={(e) =>
                    setSeo((s) => ({ ...s, title: e.target.value }))
                  }
                  className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface-alt px-2.5 text-text-primary"
                />
              </label>
              <label className="block">
                <span className="text-text-secondary">SEO Description</span>
                <textarea
                  rows={2}
                  value={seo.description || ""}
                  onChange={(e) =>
                    setSeo((s) => ({ ...s, description: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-surface-alt p-2 text-text-primary"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Center: Sortable Block Canvas */}
        <div className="space-y-2.5 rounded-2xl border border-border-subtle bg-surface p-4 lg:col-span-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Susunan Blok Halaman ({blocks.length})
          </h3>
          {blocks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle p-6 text-center text-xs text-text-secondary">
              Belum ada blok. Klik salah satu blok di panel kiri untuk mulai
              menyusun halaman event.
            </p>
          ) : (
            <ul className="space-y-2">
              {blocks.map((block, idx) => {
                const active = selectedId === block.id;
                const label =
                  BLOCK_CATALOG.find((c) => c.type === block.type)?.label ||
                  block.type;
                return (
                  <li
                    key={block.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(idx)}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                      active
                        ? "border-brand-maroon bg-brand-maroon/5"
                        : "border-border-subtle bg-surface-alt"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(block.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <GripVertical className="h-4 w-4 shrink-0 text-text-secondary" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-text-primary">
                          {label}
                        </p>
                        <p className="truncate font-mono text-[11px] text-text-secondary">
                          {typeof block.data.headline === "string"
                            ? block.data.headline
                            : typeof block.data.title === "string"
                              ? block.data.title
                              : block.id}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveBlock(idx, -1)}
                        aria-label="Pindah blok ke atas"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-text-primary disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === blocks.length - 1}
                        onClick={() => moveBlock(idx, 1)}
                        aria-label="Pindah blok ke bawah"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-text-primary disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeBlock(block.id)}
                        aria-label="Hapus blok"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-status-error hover:bg-status-error/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right: Inspector */}
        <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-4 lg:col-span-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Properti Blok Terpilih
          </h3>
          {!selectedBlock ? (
            <p className="text-xs text-text-secondary">
              Pilih blok di kolom tengah untuk mengubah kontennya.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <p className="font-mono font-semibold text-brand-maroon">
                Tipe: {selectedBlock.type}
              </p>

              {selectedBlock.type === "hero" ? (
                <>
                  <label className="block">
                    <span className="text-text-secondary">Headline</span>
                    <input
                      type="text"
                      value={String(selectedBlock.data.headline || "")}
                      onChange={(e) =>
                        updateBlockField(
                          selectedBlock.id,
                          "headline",
                          e.target.value
                        )
                      }
                      className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                    />
                  </label>
                  <label className="block">
                    <span className="text-text-secondary">Subheadline</span>
                    <textarea
                      rows={3}
                      value={String(selectedBlock.data.subheadline || "")}
                      onChange={(e) =>
                        updateBlockField(
                          selectedBlock.id,
                          "subheadline",
                          e.target.value
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface-alt p-2.5 text-sm text-text-primary"
                    />
                  </label>
                  <label className="block">
                    <span className="text-text-secondary">Label Tombol CTA</span>
                    <input
                      type="text"
                      value={String(selectedBlock.data.ctaLabel || "")}
                      onChange={(e) =>
                        updateBlockField(
                          selectedBlock.id,
                          "ctaLabel",
                          e.target.value
                        )
                      }
                      className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                    />
                  </label>
                </>
              ) : selectedBlock.type === "custom_html" ? (
                <>
                  <label className="block">
                    <span className="text-text-secondary">
                      Custom HTML (tag &lt;script&gt; diblokir otomatis)
                    </span>
                    <textarea
                      rows={5}
                      value={String(selectedBlock.data.html || "")}
                      onChange={(e) =>
                        updateBlockField(
                          selectedBlock.id,
                          "html",
                          e.target.value
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface-alt p-2.5 font-mono text-xs text-text-primary"
                    />
                  </label>
                  <label className="block">
                    <span className="text-text-secondary">Scoped CSS</span>
                    <textarea
                      rows={4}
                      value={String(selectedBlock.data.css || "")}
                      onChange={(e) =>
                        updateBlockField(selectedBlock.id, "css", e.target.value)
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface-alt p-2.5 font-mono text-xs text-text-primary"
                    />
                  </label>
                </>
              ) : (
                <>
                  {"title" in selectedBlock.data ? (
                    <label className="block">
                      <span className="text-text-secondary">Judul Seksi</span>
                      <input
                        type="text"
                        value={String(selectedBlock.data.title || "")}
                        onChange={(e) =>
                          updateBlockField(
                            selectedBlock.id,
                            "title",
                            e.target.value
                          )
                        }
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                      />
                    </label>
                  ) : null}
                  {"label" in selectedBlock.data ? (
                    <label className="block">
                      <span className="text-text-secondary">Label</span>
                      <input
                        type="text"
                        value={String(selectedBlock.data.label || "")}
                        onChange={(e) =>
                          updateBlockField(
                            selectedBlock.id,
                            "label",
                            e.target.value
                          )
                        }
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                      />
                    </label>
                  ) : null}
                  {"venue" in selectedBlock.data ? (
                    <>
                      <label className="block">
                        <span className="text-text-secondary">Nama Venue</span>
                        <input
                          type="text"
                          value={String(selectedBlock.data.venue || "")}
                          onChange={(e) =>
                            updateBlockField(
                              selectedBlock.id,
                              "venue",
                              e.target.value
                            )
                          }
                          className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                        />
                      </label>
                      <label className="block">
                        <span className="text-text-secondary">Alamat</span>
                        <input
                          type="text"
                          value={String(selectedBlock.data.address || "")}
                          onChange={(e) =>
                            updateBlockField(
                              selectedBlock.id,
                              "address",
                              e.target.value
                            )
                          }
                          className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                        />
                      </label>
                    </>
                  ) : null}
                  {"items" in selectedBlock.data ? (
                    <label className="block">
                      <span className="text-text-secondary">
                        Daftar Item (JSON Array)
                      </span>
                      <textarea
                        rows={7}
                        defaultValue={JSON.stringify(
                          selectedBlock.data.items,
                          null,
                          2
                        )}
                        key={selectedBlock.id}
                        onBlur={(e) => {
                          try {
                            const parsed = JSON.parse(e.target.value);
                            if (Array.isArray(parsed)) {
                              updateBlockField(
                                selectedBlock.id,
                                "items",
                                parsed
                              );
                              setErrorMsg(null);
                            }
                          } catch {
                            setErrorMsg("Format JSON items tidak valid.");
                          }
                        }}
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-surface-alt p-2.5 font-mono text-xs text-text-primary"
                      />
                    </label>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
