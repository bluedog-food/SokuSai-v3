const TEXT = {
  open: null,
  hidden: 'この夜空は見られません。',
  closed: 'この夜空は見られません。',
  detached:
    'この夜空は見られますが、新しくは飛ばせません。もう一度URLを登録すると、新しい夜空で続けられます。',
} as const;

export function SkyStatus({ status }: { status: keyof typeof TEXT }) {
  return TEXT[status] && <p className="mt-2 text-std-16N-170">{TEXT[status]}</p>;
}
