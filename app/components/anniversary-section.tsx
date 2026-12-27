import { Form } from 'react-router';
import { ANNIVERSARY_LIMIT, type MonthDay } from '../../domain/anniversary.ts';
import { Button } from './button.tsx';
import { MonthDayFields } from './month-day-fields.tsx';

type Item = MonthDay & { slot: number; effective: boolean };

const readable = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${month}月${day}日`;
};

export function AnniversarySection({ items, lockedUntil }: { items: Item[]; lockedUntil: string | null }) {
  return (
    <section className="mt-16">
      <h2 className="text-std-24B-150">記念日</h2>
      <ul className="mt-6 flex list-disc flex-col gap-2 pl-6 text-std-16N-170">
        <li>記念日には、淡い水色の特別な用紙が届き、特別な星になります。3件まで登録できます。</li>
        <li>使えるのは登録した翌日からです。今日の日付を登録した場合は、来年からになります。</li>
        <li>変更と削除は、合わせて30日に1回までです。元の記念日は、すぐに使えなくなります。</li>
      </ul>
      {lockedUntil && items.length > 0 && (
        <p className="mt-6 text-std-16B-170">次に変更や削除ができるのは、{readable(lockedUntil)}です。</p>
      )}
      <ul className="mt-6 flex flex-col gap-6">
        {items.map(({ slot, month, day, effective }) => (
          <li className="rounded-16 border border-solid-gray-420 p-6" key={`${slot}-${month}-${day}`}>
            <h3 className="text-std-20B-150">
              {month}月{day}日
            </h3>
            {!effective && <p className="text-std-16N-170">明日から有効になります。</p>}
            {!lockedUntil && (
              <Form className="mt-2 flex flex-col gap-2" method="post">
                <input name="slot" type="hidden" value={slot} />
                <MonthDayFields day={day} month={month} />
                <div className="flex gap-2">
                  <Button aria-label={`${month}月${day}日を変更する`} name="intent" type="submit" value="change-anniversary" variant="outline">
                    変更する
                  </Button>
                  <Button aria-label={`${month}月${day}日を削除する`} name="intent" type="submit" value="remove-anniversary" variant="text">
                    削除する
                  </Button>
                </div>
              </Form>
            )}
          </li>
        ))}
      </ul>
      {items.length < ANNIVERSARY_LIMIT && (
        <Form className="mt-6 flex flex-col gap-6" key={items.length} method="post">
          <fieldset>
            <legend className="mb-2 text-std-20B-150">記念日を追加する</legend>
            <MonthDayFields />
          </fieldset>
          <Button name="intent" type="submit" value="add-anniversary" variant="outline">
            追加する
          </Button>
        </Form>
      )}
    </section>
  );
}
