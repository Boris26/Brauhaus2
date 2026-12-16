import {act, render, screen} from '@testing-library/react';
import ProcessArrowBar from './ProcessArrowBar';

it('reflows rows on the next frame and ignores the resulting height change', () => {
  const originalObserver = window.ResizeObserver;
  const disconnect = jest.fn();
  let resize: (width: number, height: number) => void = () => {};
  window.ResizeObserver = class implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resize = (width, height) => callback([
        {contentRect: {width, height}} as ResizeObserverEntry,
      ], this);
    }

    observe() {}
    unobserve() {}
    disconnect = disconnect;
  };
  const frames: FrameRequestCallback[] = [];
  const request = jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
  const cancel = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({width: 400} as DOMRect);

  try {
    const items = ['A', 'B', 'C', 'D'].map(id => ({id, label: id, status: 'Geplant', icon: null}));
    const {unmount} = render(<ProcessArrowBar compact label="Gärungsaktionen" items={items} onSelect={jest.fn()} />);
    const bar = screen.getByRole('group', {name: 'Gärungsaktionen'});
    expect(bar.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');

    act(() => resize(800, 75));
    expect(bar.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    act(() => frames[0](0));
    expect(bar.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');

    act(() => resize(800, 36));
    expect(request).toHaveBeenCalledTimes(1);
    act(() => resize(400, 36));
    unmount();
    expect(cancel).toHaveBeenCalledWith(2);
    expect(disconnect).toHaveBeenCalledTimes(1);
  } finally {
    window.ResizeObserver = originalObserver;
    request.mockRestore();
    cancel.mockRestore();
    rect.mockRestore();
  }
});
