const ORB_SIZE = 88;
const EDGE_MARGIN = 12;

function finiteNumber(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function normalizeWorkArea(workArea) {
  return {
    x: finiteNumber(workArea?.x),
    y: finiteNumber(workArea?.y),
    width: Math.max(0, finiteNumber(workArea?.width)),
    height: Math.max(0, finiteNumber(workArea?.height)),
  };
}

function clampOrbPosition(position, workArea, size = ORB_SIZE, margin = 0) {
  const area = normalizeWorkArea(workArea);
  const orbSize = Math.max(1, finiteNumber(size, ORB_SIZE));
  const inset = Math.max(0, finiteNumber(margin));
  const minX = area.x + inset;
  const minY = area.y + inset;
  const maxX = Math.max(minX, area.x + area.width - orbSize - inset);
  const maxY = Math.max(minY, area.y + area.height - orbSize - inset);

  return {
    x: Math.round(Math.max(minX, Math.min(maxX, finiteNumber(position?.x, minX)))),
    y: Math.round(Math.max(minY, Math.min(maxY, finiteNumber(position?.y, minY)))),
  };
}

function snapOrbPosition(position, workArea, size = ORB_SIZE, margin = EDGE_MARGIN) {
  const area = normalizeWorkArea(workArea);
  const clamped = clampOrbPosition(position, area, size, margin);
  const left = area.x + margin;
  const right = Math.max(left, area.x + area.width - size - margin);
  const top = area.y + margin;
  const bottom = Math.max(top, area.y + area.height - size - margin);
  const distances = [
    { edge: 'left', distance: Math.abs(clamped.x - left) },
    { edge: 'right', distance: Math.abs(right - clamped.x) },
    { edge: 'top', distance: Math.abs(clamped.y - top) },
    { edge: 'bottom', distance: Math.abs(bottom - clamped.y) },
  ];
  const nearest = distances.reduce((best, candidate) =>
    candidate.distance < best.distance ? candidate : best
  );

  if (nearest.edge === 'left') clamped.x = left;
  if (nearest.edge === 'right') clamped.x = right;
  if (nearest.edge === 'top') clamped.y = top;
  if (nearest.edge === 'bottom') clamped.y = bottom;
  return clamped;
}

function pointDistanceSquared(point, workArea) {
  const area = normalizeWorkArea(workArea);
  const closestX = Math.max(area.x, Math.min(area.x + area.width, point.x));
  const closestY = Math.max(area.y, Math.min(area.y + area.height, point.y));
  return ((point.x - closestX) ** 2) + ((point.y - closestY) ** 2);
}

function selectDisplay(position, displays, size = ORB_SIZE) {
  if (!Array.isArray(displays) || displays.length === 0) return null;
  const center = {
    x: finiteNumber(position?.x) + (size / 2),
    y: finiteNumber(position?.y) + (size / 2),
  };

  return displays.reduce((nearest, display) => {
    if (!nearest) return display;
    return pointDistanceSquared(center, display.workArea) < pointDistanceSquared(center, nearest.workArea)
      ? display
      : nearest;
  }, null);
}

function restoreOrbPosition(savedPosition, displays, size = ORB_SIZE, margin = EDGE_MARGIN) {
  const display = selectDisplay(savedPosition, displays, size) || displays?.[0];
  if (!display) return { x: margin, y: margin };
  return snapOrbPosition(savedPosition, display.workArea, size, margin);
}

module.exports = {
  EDGE_MARGIN,
  ORB_SIZE,
  clampOrbPosition,
  restoreOrbPosition,
  selectDisplay,
  snapOrbPosition,
};
