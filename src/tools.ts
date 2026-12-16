export const categories = [
  ["all", "Все инструменты"],
  ["optimize", "Оптимизация"],
  ["geometry", "Размеры и кадр"],
  ["convert", "Конвертация"],
  ["protect", "PDF и защита"],
  ["color", "Коррекция и коллаж"],
] as const;

export type Category = typeof categories[number][0];
type Setting = readonly [label: string, control: 'number' | 'checkbox' | 'select' | 'range' | 'text', value: string];

export type ToolId =
  | 'favicon'
  | 'blur'
  | 'color-picker'
  | 'compress'
  | 'crop'
  | 'compress-target'
  | 'resize'
  | 'convert'
  | 'heic-to-jpg'
  | 'photo-to-pdf'
  | 'watermark'
  | 'remove-exif'
  | 'rotate'
  | 'adjust'
  | 'collage';

export interface Tool {
  id: ToolId;
  title: string;
  heading?: string;
  category: Exclude<Category, 'all'>;
  icon: string;
  formats: string;
  description: string;
  featured: boolean;
  input: 'single' | 'batch' | 'aggregate';
  panel?: 'web' | 'target' | 'crop' | 'resize';
  fields?: readonly Setting[];
}

export const tools = [
  {
    id: "compress",
    title: "Сжатие фотографий",
    category: "optimize",
    formats: "JPG · PNG · WebP",
    description: "Уменьшите размер файлов JPG, PNG и WebP для сайта, мессенджеров и маркетплейсов с настройкой качества и ширины.",
    icon: "compress",
    heading: "Сжать фото",
    featured: false,
    input: "batch",
    panel: "web",
  },
  {
    id: "crop",
    title: "Обрезка фотографий",
    category: "geometry",
    formats: "1:1 · 4:3 · 3:2 · 16:9 · 9:16 · 4:5 · Свободно",
    description: "Кадрируйте изображение вручную или выберите готовые пропорции для карточек товаров и соцсетей.",
    icon: "crop",
    heading: "Обрезать фото",
    featured: false,
    input: "single",
    panel: "crop",
  },
  {
    id: "resize",
    title: "Изменение размера фото",
    category: "geometry",
    formats: "px · % · Пресеты",
    description: "Задайте ширину и высоту в пикселях или выберите масштаб в процентах. В режиме «Пиксели» сохранение пропорций можно отключить.",
    icon: "resize",
    featured: true,
    input: "batch",
    panel: "resize",
  },
  {
    id: "convert",
    title: "Конвертация JPG, PNG, WebP и AVIF",
    category: "convert",
    formats: "JPG ↔ PNG ↔ WebP ↔ AVIF",
    description: "Смените формат и настройте качество. Прозрачность сохраняется в поддерживаемых форматах.",
    icon: "convert",
    featured: true,
    input: "batch",
    fields: [["Формат результата", "select", "JPG|PNG|WebP|AVIF"]],
  },
  {
    id: "compress-target",
    title: "Сжатие до заданного размера",
    category: "optimize",
    formats: "До 100 КиБ · 500 КиБ · 2 МиБ",
    description: "Автоматический подбор качества под строгий лимит размера файла для анкет, порталов и объявлений.",
    icon: "target",
    featured: false,
    input: "batch",
    panel: "target",
  },
  {
    id: "heic-to-jpg",
    title: "HEIC в JPG",
    category: "convert",
    formats: "Фото с iPhone → JPG",
    description: "Преобразуйте снимки HEIC с iPhone и iPad в JPG.",
    icon: "iphone",
    featured: true,
    input: "batch",
    fields: [["Формат результата", "select", "JPG"], ["Качество JPG", "range", "90"]],
  },
  {
    id: "rotate",
    title: "Поворот и зеркальное отражение",
    category: "geometry",
    formats: "0° · 90° · 180° · 270° · Отражение",
    description: "Разверните перевёрнутый кадр или отразите фото по горизонтали и вертикали.",
    icon: "rotate",
    featured: false,
    input: "batch",
    fields: [["Угол поворота", "select", "90°|180°|270°"], ["Отражение", "select", "Без отражения|Горизонтально|Вертикально"]],
  },
  {
    id: "photo-to-pdf",
    title: "Фото в PDF",
    category: "protect",
    formats: "A4 · По размеру фото · Поля",
    description: "Объедините несколько фотографий документов или чеков в один аккуратный PDF-файл.",
    icon: "photoPdf",
    featured: true,
    input: "aggregate",
    fields: [["Формат страницы", "select", "A4|По размеру фото"], ["Поля, мм", "number", "10"]],
  },
  {
    id: "watermark",
    title: "Водяные знаки на фото",
    category: "protect",
    formats: "Текст · Логотип · Сетка · Поворот",
    description: "Нанесите текст, логотип или повторяющуюся сетку защиты на карточки товаров и портфолио.",
    icon: "watermark",
    featured: false,
    input: "batch",
    fields: [["Тип знака", "select", "Текст|Логотип"], ["Текст водяного знака", "text", ""], ["Непрозрачность", "range", "50"]],
  },
  {
    id: "remove-exif",
    title: "Удаление EXIF и GPS-метаданных",
    category: "protect",
    formats: "EXIF · GPS · XMP · IPTC",
    description: "Удалите геолокацию, дату съёмки, модель камеры и скрытые данные. Качество фото в большинстве случаев сохраняется.",
    icon: "exif",
    featured: false,
    input: "batch",
    fields: [["Сохранять цветовой профиль", "checkbox", "true"]],
  },
  {
    id: "adjust",
    title: "Коррекция яркости, контраста и насыщенности",
    category: "color",
    formats: "Свет · Контраст · Цвет",
    description: "Настройте яркость, контраст и насыщенность и сравните фото до и после.",
    icon: "adjust",
    featured: false,
    input: "batch",
    fields: [["Яркость", "range", "50"], ["Контраст", "range", "50"], ["Насыщенность", "range", "50"]],
  },
  {
    id: "collage",
    title: "Объединение фото в коллаж",
    category: "color",
    formats: "Ряд · Столбец · Сетка",
    description: "Соедините 2–9 фотографий в горизонтальную ленту, вертикальный столбец или сетку с отступами и фоном.",
    icon: "collage",
    featured: false,
    input: "aggregate",
    fields: [["Макет", "select", "Ряд|Столбец|Сетка"], ["Отступы, px", "number", "12"]],
  },
  {
    "id": "color-picker",
    "title": "Пипетка",
    "description": "Определите цвет пикселя по фото и скопируйте код HEX или RGB с указанием прозрачности.",
    "category": "color",
    "icon": "adjust",
    "formats": "HEX · RGB · α",
    "input": "single",
    "featured": false
  },
  {
    "id": "blur",
    "title": "Размытие и пикселизация",
    "description": "Размойте область фотографии или закройте её мозаикой с настройкой интенсивности.",
    "category": "protect",
    "icon": "crop",
    "formats": "PNG",
    "input": "single",
    "featured": false
  },
  {
    "id": "favicon",
    "title": "Генератор favicon",
    "description": "Создайте иконки сайта из фотографии или логотипа: ICO и шесть размеров PNG в ZIP.",
    "category": "convert",
    "icon": "resize",
    "formats": "ICO · PNG · ZIP",
    "input": "single",
    "featured": false
  },
] as const satisfies readonly Tool[];

export const toolRegistry = new Map<string, Tool>(tools.map(tool => [tool.id, tool]));
export const toolPath = (id: ToolId | 'home') => id === 'home' ? '/' : '/' + id + '/';

// One cross-section registry; legacy image registry remains intentionally unchanged.
import { plannedDocumentTools, activeDocumentTools, type PlannedDocumentId, type documentTools } from './documents/registry.ts';
export type UnifiedTool =
  | { kind: 'image'; owner: 'images'; id: ToolId; state: 'available'; sections: readonly ('images' | 'documents')[]; tool: Tool }
  | { kind: 'document'; owner: 'documents'; id: PlannedDocumentId; state: 'planned' | 'available'; sections: readonly ['documents']; tool: typeof documentTools[number] };
export const allTools: readonly UnifiedTool[] = [
  ...tools.map((tool): UnifiedTool => ({ kind: 'image', owner: 'images', id: tool.id, state: 'available', sections: tool.id === 'photo-to-pdf' ? ['images', 'documents'] : ['images'], tool })),
  ...activeDocumentTools.map((tool): UnifiedTool => ({ kind: 'document', owner: 'documents', id: tool.id, state: 'available', sections: ['documents'], tool })),
  ...plannedDocumentTools.map((tool): UnifiedTool => ({ kind: 'document', owner: 'documents', id: tool.id, state: 'planned', sections: ['documents'], tool })),
];
export const allToolRegistry = new Map(allTools.map(tool => [tool.id, tool] as const));
