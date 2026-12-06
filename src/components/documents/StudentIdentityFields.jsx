import React from 'react';

export default function StudentIdentityFields({ student, onChange, nameLabel = 'Full name', includeCourse = false }) {
  const fields = [
    ['name', nameLabel],
    ['registration', 'Registration number'],
    ...(includeCourse ? [['course', 'Course short name']] : []),
    ['gender', 'Gender'],
    ['signature', 'Signature / initials']
  ];

  return fields.map(([key, label]) => (
    <label className="document-field" key={key}>
      {label}
      <input
        value={student[key]}
        onChange={event => onChange(key, event.target.value)}
        placeholder={label}
      />
    </label>
  ));
}
