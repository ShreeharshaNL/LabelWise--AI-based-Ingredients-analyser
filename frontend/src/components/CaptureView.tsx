import { useRef } from 'react';
import { motion } from 'framer-motion';
import { Camera, Upload, Edit3, Sparkles } from 'lucide-react';
import { SUPPORTED_IMAGE_TYPES, validateImageFile } from '../lib/imageValidation';

const ACCEPT = SUPPORTED_IMAGE_TYPES.join(',');

export const SAMPLE_PRODUCTS = [
  {
    title: 'Jam Biscuits',
    subtitle: 'Ultra-processed snack',
    icon: '🍪',
    text: 'Refined Wheat Flour (Maida), Sugar, Refined Palm Oil, Invert Sugar Syrup, Milk Solids, Edible Common Salt, Emulsifiers [INS 322(i), INS 471], Raising Agents [INS 503(ii), INS 500(ii)], Gelling Agent [INS 440], Acidity Regulator [INS 330], Synthetic Food Colours [INS 122], Artificial Strawberry Flavouring Substances.',
  },
  {
    title: 'Choco Cake',
    subtitle: 'Cream & cocoa dessert',
    icon: '🍫',
    text: 'Sugar, Refined Wheat Flour (Maida), Edible Vegetable Oil (Palm Oil), Eggs, Cocoa Solids, Humectants (422, 420), Emulsifiers (471, 477, 472b, 470a), Invert Sugar, Liquid Glucose, Preservatives (202, 282), Baking Powder, Artificial Vanilla Flavouring.',
  },
  {
    title: 'Potato Chips',
    subtitle: 'Fried savory snack',
    icon: '🥔',
    text: 'Potato, Edible Vegetable Oil (Palmolein Oil, Palm Oil), Seasoning (Maltodextrin, Salt, Sugar, Spices and Condiments, Flavour Enhancer (INS 627, INS 631), Acidity Regulator (INS 330, INS 296), Anticaking Agent (INS 551)).',
  },
  {
    title: 'Organic Oats',
    subtitle: 'Whole grain breakfast',
    icon: '🥣',
    text: '100% Whole Grain Rolled Oats, Chia Seeds, Flax Seeds, Dried Almonds, Natural Cinnamon Powder.',
  },
];

interface CaptureViewProps {
  onSelect: (file: File) => void;
  onInvalid: (message: string) => void;
  onManualEntry?: (initialText?: string) => void;
}

export function CaptureView({ onSelect, onInvalid, onManualEntry }: CaptureViewProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const error = validateImageFile(file);
    if (error) {
      onInvalid(error);
      return;
    }
    onSelect(file);
  };

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.08, delayChildren: 0.05 },
    },
  };

  const item = {
    hidden: { opacity: 0, y: 15 },
    show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const } },
  };

  return (
    <motion.div
      className="flex flex-col gap-5 px-4 pt-4 pb-12 max-w-lg mx-auto"
      variants={container}
      initial="hidden"
      animate="show"
    >
      <motion.div variants={item} className="text-center">
        <motion.h2
          className="text-2xl font-bold text-[#202124]"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Analyze Ingredient Label
        </motion.h2>
        <motion.p className="mt-1 text-xs text-[#5f6368]">
          Capture a photo, upload an image, or enter ingredients directly
        </motion.p>
      </motion.div>

      {/* ── Primary Action: Camera ── */}
      <motion.button
        variants={item}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
        className="group relative flex items-center gap-4 rounded-2xl border-2 border-[#4285F4]/30 bg-[#4285F4]/5 p-4 text-left transition-all hover:border-[#4285F4]/70 hover:bg-[#4285F4]/10 shadow-sm"
        onClick={() => cameraInputRef.current?.click()}
      >
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#4285F4] text-white shadow-md shadow-[#4285F4]/30">
          <Camera className="h-7 w-7" />
        </div>
        <div>
          <span className="text-base font-bold text-[#202124] block">Take Photo</span>
          <p className="text-xs text-[#5f6368]">Use camera to snap product ingredient list</p>
        </div>
      </motion.button>

      {/* ── Secondary Action: Upload ── */}
      <motion.button
        variants={item}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
        className="group flex items-center gap-4 rounded-2xl border-2 border-slate-200 bg-white p-4 text-left transition-all hover:border-slate-300 hover:shadow-sm"
        onClick={() => uploadInputRef.current?.click()}
      >
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
          <Upload className="h-6 w-6" />
        </div>
        <div>
          <span className="text-base font-bold text-[#202124] block">Upload Image</span>
          <p className="text-xs text-[#5f6368]">JPG, PNG, or WebP up to 10MB</p>
        </div>
      </motion.button>

      {/* ── Manual Entry Action ── */}
      {onManualEntry && (
        <motion.button
          variants={item}
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          className="group flex items-center gap-4 rounded-2xl border-2 border-dashed border-amber-300/80 bg-amber-50/60 p-4 text-left transition-all hover:border-amber-400 hover:bg-amber-100/60"
          onClick={() => onManualEntry()}
        >
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-md shadow-amber-500/20">
            <Edit3 className="h-6 w-6" />
          </div>
          <div>
            <span className="text-base font-bold text-[#202124] block">Type or Paste Ingredients</span>
            <p className="text-xs text-[#5f6368]">No photo required — paste directly</p>
          </div>
        </motion.button>
      )}

      {/* ── Sample Products Section ── */}
      {onManualEntry && (
        <motion.div variants={item} className="mt-2">
          <div className="flex items-center gap-1.5 mb-2.5">
            <Sparkles className="h-4 w-4 text-amber-600" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Or Try Sample Products
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {SAMPLE_PRODUCTS.map((prod) => (
              <button
                key={prod.title}
                type="button"
                onClick={() => onManualEntry(prod.text)}
                className="flex flex-col text-left p-3 rounded-xl border border-slate-200 bg-white hover:border-amber-400 hover:bg-amber-50/30 transition-all shadow-sm"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xl">{prod.icon}</span>
                  <span className="text-xs font-bold text-slate-900 leading-tight">{prod.title}</span>
                </div>
                <span className="text-[10px] text-slate-500">{prod.subtitle}</span>
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {/* ── Hidden Inputs ── */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleChange}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={handleChange}
      />
    </motion.div>
  );
}
