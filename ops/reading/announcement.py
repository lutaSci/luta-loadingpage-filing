"""Create one Feishu card from a verified release and the pinned private queue."""
import json
from datetime import datetime, timedelta

from materialize import BEIJING, previous_count, require, sha
from release import history_tip

ORIGIN = 'https://lutaai.com'
# The fixed queue starts at P08. P06 and P07 were published before the switch.
PRIOR_TITLES = ['《药师琉璃光如来本愿功德经》', '《佛说阿弥陀经》']


def beijing(value):
    stamp = datetime.fromisoformat(value)
    require(stamp.tzinfo is not None, 'missing timezone')
    return stamp.astimezone(BEIJING)


def scope_label(item):
    book = item['book']
    if book.get('contentKind') == 'guide':
        return '专题导览'
    return book['localized']['zh-cn']['scopeLabel']


def name(item):
    text = item['book']['localized']['zh-cn']
    title = text['title']
    require(not any(c in title for c in '|\r\n[]<>'), 'invalid table title')
    scope = scope_label(item)
    excerpt = ('选读' in scope or '选段' in scope) and not title.endswith(('选读', '选段'))
    return f'《{title}》' + ('选读' if excerpt else '')


def receipt_digest(receipt):
    return sha(json.dumps(receipt, sort_keys=True, separators=(',', ':')).encode())


def validate(items, receipts, maintenance=(), recoveries=None):
    require(len(receipts) <= len(items), 'unexpected release count')
    for index, receipt in enumerate(receipts):
        item = items[index]
        require(receipt['plan'] == item['plan'] and receipt['slot'] == item['slot']
                and receipt['version'] == item['book']['version'], 'release mismatch')
        slot = beijing(item['slot'])
        start = beijing(receipt['started'])
        require(slot <= start <= beijing(receipt['verified']), 'invalid release time')
        if start >= slot + timedelta(minutes=30):
            require((recoveries or {}).get(item['plan']) == receipt_digest(receipt),
                    'unapproved late receipt')
        require(set(receipt['urls']) == {ORIGIN + path for path in item['baselines']}, 'unexpected URLs')
    return history_tip(receipts, maintenance, items)


def card(items, receipts, index, maintenance=(), recoveries=None):
    validate(items, receipts, maintenance, recoveries)
    receipt = receipts[index]
    return render(items, index, len(receipts), beijing(receipt['started']), beijing(receipt['verified']))


def render(items, index, completed, started, published):
    item = items[index]
    scope = scope_label(item)
    guide = item['book'].get('contentKind') == 'guide'
    slot = beijing(item['slot'])
    if started >= slot + timedelta(minutes=30):
        scope += f'（补发，原定 {slot:%m/%d %H:%M}）'
    target = '导览' if guide else '原文'
    links = ' ｜ '.join(f'[{label}{target}]({ORIGIN}/global/{locale}/sutras/{item["slug"]})'
                       for locale, label in [('zh-cn', '简体'), ('zh-tw', '繁体')])
    elements = []

    def markdown(content):
        elements.append({'tag': 'markdown', 'content': content})

    verified_time = published.strftime('%H:%M:%S' if published.date() == started.date() else '%Y-%m-%d %H:%M:%S')
    markdown(f'**{name(item)}**\n{scope}\n\n'
             f'**{started:%Y 年 %m 月 %d 日}**（北京时间）\n'
             f'{started:%H:%M:%S} 开始发布 · {verified_time} 官网验证通过\n{links}')
    # A delayed delivery must not list already released books as upcoming.
    remaining = items[completed:]
    previous = (PRIOR_TITLES + [name(row) for row in items[max(0, index-2):index]])[-2:]
    total = len(items) - previous_count(items) if items[-1].get('_batch') else int(items[-1]['plan'][1:])
    elements.append({'tag': 'hr'})
    markdown(f'📚 **本期进度**\n**已发布 {total - len(remaining)} / {total} 篇** · 待发布 {len(remaining)} 篇\n'
             f'此前两篇分别为{"".join(previous)}。\n[查看阅读专区 →]({ORIGIN}/global/zh-cn/sutras)')
    elements.append({'tag': 'hr'})
    if remaining:
        days = {}
        for row in remaining:
            when = beijing(row['slot'])
            days.setdefault(when.date(), {})[when.strftime('%H:%M')] = name(row)
        markdown('📅 **后续排期**（北京时间）')
        if all(set(times) <= {'08:00', '22:00'} for times in days.values()):
            header = '| 日期 | 08:00 | 22:00 |'
            lines = [f'| {day:%m/%d} | {times.get("08:00", "—")} | {times.get("22:00", "—")} |'
                     for day, times in days.items()]
        else:
            header = '| 日期 | 时间 | 经文 |'
            lines = [f'| {day:%Y/%m/%d} | {slot} | {title} |'
                     for day, times in days.items() for slot, title in times.items()]
        markdown(header + '\n| --- | --- | --- |\n' + '\n'.join(lines))
    else:
        markdown('本期经文已全部发布。')
    return {'schema': '2.0', 'config': {'enable_forward': False},
            'header': {'template': 'green', 'title': {'tag': 'plain_text', 'content': '✅ 汝塔官网 · 专题已发布' if guide else '✅ 汝塔官网 · 经文已发布'}},
            'body': {'elements': elements}}
