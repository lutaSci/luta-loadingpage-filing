"""Create one Feishu card from a verified release and the pinned private queue."""
from datetime import datetime, timedelta

from materialize import BEIJING, require

ORIGIN = 'https://lutaai.com'


def beijing(value):
    stamp = datetime.fromisoformat(value)
    require(stamp.tzinfo is not None, 'missing timezone')
    return stamp.astimezone(BEIJING)


def name(item):
    text = item['book']['localized']['zh-cn']
    title = text['title']
    require(not any(c in title for c in '|\r\n[]<>'), 'invalid table title')
    excerpt = '选读' in text['scopeLabel'] or '选段' in text['scopeLabel']
    return f'《{title}》' + ('选读' if excerpt else '')


def validate(items, receipts):
    require(len(receipts) <= len(items), 'unexpected release count')
    for index, receipt in enumerate(receipts):
        item = items[index]
        require(receipt['plan'] == item['plan'] and receipt['slot'] == item['slot']
                and receipt['version'] == item['book']['version'], 'release mismatch')
        slot = beijing(item['slot'])
        start = beijing(receipt['started'])
        require(slot <= start < slot + timedelta(minutes=30)
                and start <= beijing(receipt['verified']), 'invalid release time')
        require(set(receipt['urls']) == {ORIGIN + path for path in item['baselines']}, 'unexpected URLs')
        if index:
            require(receipt['previous'] == receipts[index - 1]['image'], 'broken release history')


def card(items, receipts, index):
    validate(items, receipts)
    item, receipt = items[index], receipts[index]
    started = beijing(receipt['started'])
    published = beijing(receipt['verified'])
    scope = item['book']['localized']['zh-cn']['scopeLabel']
    links = ' · '.join(f'[{label}]({ORIGIN}/global/{locale}/sutras/{item["slug"]})'
                       for locale, label in [('zh-cn', '简体原文'), ('zh-tw', '繁体原文')])
    elements = []

    def markdown(content):
        elements.append({'tag': 'markdown', 'content': content})

    markdown(f'**{name(item)}**\n{scope}\n'
             f'发布时间（北京时间） {started:%Y-%m-%d %H:%M:%S} 开始切换\n'
             f'正式站验证通过 {published:%Y-%m-%d %H:%M:%S}\n{links}')
    # A delayed delivery must not list already released books as upcoming.
    remaining = items[len(receipts):]
    if remaining:
        days = {}
        for row in remaining:
            when = beijing(row['slot'])
            days.setdefault(when.date(), {})[when.hour] = name(row)
        markdown(f'**后续排期 · 还剩 {len(remaining)} 篇**（北京时间）')
        # The Markdown renderer paginates after five data rows.
        lines = [f'| {day:%m/%d} | {day_items.get(8, "—")} | {day_items.get(22, "—")} |'
                 for day, day_items in days.items()]
        for first in range(0, len(lines), 5):
            markdown('| 日期 | 08:00 | 22:00 |\n| --- | --- | --- |\n' +
                     '\n'.join(lines[first:first + 5]))
    else:
        markdown('本期经文已全部发布。')
    return {'schema': '2.0', 'config': {'enable_forward': False},
            'header': {'template': 'green', 'title': {'tag': 'plain_text', 'content': '汝塔官网 · 经文已发布'}},
            'body': {'elements': elements}}
