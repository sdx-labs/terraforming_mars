"""Opaque sRGB contrast for rendered SVG text, which axe marks for manual review.

Reject unsupported/transparent colors instead of silently ignoring compositing.
"""
import re

def luminance(color):
    assert re.fullmatch(r'rgba?\([\d.,\s]+\)', color), color
    channels = [float(n) for n in re.findall(r'[\d.]+', color)]
    assert len(channels) == 3 or (len(channels) == 4 and channels[3] == 1), color
    linear = [n / 255 / 12.92 if n / 255 <= .04045 else ((n / 255 + .055) / 1.055) ** 2.4 for n in channels[:3]]
    return sum(c * weight for c, weight in zip(linear, [.2126, .7152, .0722]))

def contrast_ratio(foreground, background):
    light, dark = sorted([luminance(foreground), luminance(background)], reverse=True)
    return (light + .05) / (dark + .05)

BOARD_COLORS = """() => {
  const result=[];
  function add(node,backdrop,property='fill',kind='text') {
    const style=getComputedStyle(node);
    for(let e=node;e;e=e.parentElement) {
      const s=getComputedStyle(e);
      if(s.opacity!=='1'||s.filter!=='none'||s.mixBlendMode!=='normal') throw Error('Contrast requires compositing: '+node.outerHTML);
    }
    result.push({label:node.closest('[data-space-id]')?.dataset.spaceId+': '+(node.textContent||node.classList.value),
      foreground:style[property],background:backdrop,kind});
  }
  for(const space of document.querySelectorAll('.board-space')) {
    const background=getComputedStyle(space.querySelector('.board-hex')).fill;
    for(const node of space.querySelectorAll('.board-coordinate,.board-bonus,.board-feature')) add(node,background);
    for(const node of space.querySelectorAll('.board-owner')) add(node,getComputedStyle(node.parentElement.querySelector('rect')).fill);
    for(const node of space.querySelectorAll('.board-glyph,.board-colony-glyph')) add(node,background,'stroke','graphic');
  }
  for(const node of document.querySelectorAll('.board-row-label,.board-colony-label')) add(node,getComputedStyle(node.closest('.mars-board')).backgroundColor);
  return result;
}"""
