import { useId, useRef, useState } from 'react';
import { Button } from './button.tsx';

/** 文面とコピーのボタン。コピーできない環境では、文面を選択状態にする */
export function CopyText({ label, text }: { label: string; text: string }) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [result, setResult] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult('コピーしました');
    } catch {
      field.current?.focus();
      field.current?.select();
      setResult('コピーできませんでした。選択した文面を、手動でコピーしてください');
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="text-std-16B-170" htmlFor={id}>
        {label}
      </label>
      <textarea
        className="w-full rounded-8 border border-solid-gray-600 bg-white p-4 text-std-16N-170 focus:outline-4 focus:outline-black focus:outline-offset-[calc(2/16*1rem)] focus:ring-[calc(2/16*1rem)] focus:ring-yellow-300"
        id={id}
        readOnly
        ref={field}
        rows={4}
        value={text}
      />
      <Button aria-label={`${label}をコピーする`} onClick={copy} variant="outline">
        コピーする
      </Button>
      <p className="text-std-16N-170" role="status">
        {result}
      </p>
    </div>
  );
}
