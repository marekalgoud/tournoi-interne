// jsdom does not yet implement form-associated custom element internals.
if (!ElementInternals.prototype.setFormValue) {
  ElementInternals.prototype.setFormValue = () => {};
  ElementInternals.prototype.setValidity = () => {};
  Object.defineProperty(ElementInternals.prototype, 'validity', {
    get: () => ({ valid: true }),
  });
}

if (typeof ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
}

if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
}

if (!Element.prototype.getAnimations) {
  Element.prototype.getAnimations = () => [];
}
