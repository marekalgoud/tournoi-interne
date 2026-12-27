import { Directive, ElementRef, forwardRef, Pipe, PipeTransform } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import '@awesome.me/webawesome/dist/components/input/input.js';
import '@awesome.me/webawesome/dist/components/textarea/textarea.js';
import '@awesome.me/webawesome/dist/components/select/select.js';
import '@awesome.me/webawesome/dist/components/radio-group/radio-group.js';
import '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/badge/badge.js';

export function selectValue(value: string | number | null | undefined): string {
  return `v${encodeURIComponent(String(value ?? ''))}`;
}

@Pipe({ name: 'selectValue' })
export class SelectValuePipe implements PipeTransform {
  transform(value: string | number | null | undefined): string {
    return selectValue(value);
  }
}

@Directive({
  selector: 'wa-select[ngModel]',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => WaSelectValueAccessor), multi: true },
  ],
  host: {
    '(input)': 'handleInput($event)',
    '(blur)': 'onTouched()',
  },
})
export class WaSelectValueAccessor implements ControlValueAccessor {
  private onChange: (value: string | number | null) => void = () => {};
  onTouched: () => void = () => {};

  constructor(private readonly element: ElementRef<HTMLElement & { value: string | null; disabled: boolean }>) {}

  writeValue(value: string | number | null | undefined): void {
    this.element.nativeElement.value = selectValue(value);
  }

  registerOnChange(fn: (value: string | number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.element.nativeElement.disabled = disabled;
  }

  handleInput(event: Event): void {
    const rawValue = (event.target as HTMLElement & { value: string | null }).value;
    const value = rawValue === null ? '' : decodeURIComponent(rawValue.slice(1));
    this.onChange(this.element.nativeElement.hasAttribute('wa-number') ? (value === '' ? null : Number(value)) : value);
  }
}

@Directive({
  selector: 'wa-input[type=number][ngModel]',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => WaNumberValueAccessor), multi: true },
  ],
  host: {
    '(input)': 'handleInput($event)',
    '(blur)': 'onTouched()',
  },
})
export class WaNumberValueAccessor implements ControlValueAccessor {
  private onChange: (value: number | null) => void = () => {};
  onTouched: () => void = () => {};

  constructor(private readonly element: ElementRef<HTMLElement & { value: string; disabled: boolean }>) {}

  writeValue(value: number | null): void {
    this.element.nativeElement.value = value == null ? '' : String(value);
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.element.nativeElement.disabled = disabled;
  }

  handleInput(event: Event): void {
    const value = (event.target as HTMLElement & { value: string }).value;
    this.onChange(value === '' ? null : Number(value));
  }
}
