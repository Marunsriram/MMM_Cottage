/**
 * js/utils/validate.js — reusable field validators.
 * Every validator returns '' (valid) or an error message string,
 * so form modules can do: const err = validators.required(value)
 */

export const validators = {
  required(value, label = 'This field') {
    if (value === undefined || value === null || String(value).trim() === '') {
      return `${label} is required.`;
    }
    return '';
  },

  mobile(value, label = 'Mobile number') {
    if (!value) return '';
    const digits = String(value).replace(/\D/g, '');
    if (digits.length !== 10) return `${label} must be exactly 10 digits.`;
    return '';
  },

  email(value, label = 'Email') {
    if (!value) return '';
    const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return pattern.test(value) ? '' : `${label} is not a valid email address.`;
  },

  pincode(value, label = 'Pincode') {
    if (!value) return '';
    return /^\d{6}$/.test(value) ? '' : `${label} must be 6 digits.`;
  },

  number(value, label = 'This field') {
    if (value === '' || value === undefined || value === null) return '';
    return Number.isNaN(Number(value)) ? `${label} must be a number.` : '';
  },

  min(value, min, label = 'This field') {
    if (value === '' || value === undefined || value === null) return '';
    return Number(value) < min ? `${label} must be at least ${min}.` : '';
  },

  gst(value, label = 'GST number') {
    if (!value) return '';
    const pattern = /^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}Z[A-Z\d]{1}$/;
    return pattern.test(value.toUpperCase()) ? '' : `${label} format looks invalid.`;
  },

  upiId(value, label = 'UPI ID') {
    if (!value) return '';
    return /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/.test(value) ? '' : `${label} format looks invalid (e.g. name@bank).`;
  }
};

/**
 * Runs a { fieldName: [validatorFns] } map against a { fieldName: value }
 * object and returns { fieldName: errorMessage } for only the fields that
 * failed. Used by every *.form.js module.
 */
export function runValidation(values, schema) {
  const errors = {};
  Object.entries(schema).forEach(([field, fns]) => {
    for (const fn of fns) {
      const message = fn(values[field]);
      if (message) {
        errors[field] = message;
        break;
      }
    }
  });
  return errors;
}
