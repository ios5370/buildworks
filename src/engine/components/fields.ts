export interface ParamOption {
  value: string;
  label: string;
}

export interface ParamField {
  key: string;
  label: string;
  type: 'number' | 'select' | 'boolean' | 'text';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: ParamOption[];
  help?: string;
  group?: string;
}
