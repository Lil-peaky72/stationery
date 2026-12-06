import React from 'react';

const BASE_FIELDS = [
  ['name', 'Full name'],
  ['registration', 'Registration number'],
  ['gender', 'Gender'],
  ['signature', 'Signature / initials']
];

export default function StudentIdentityFields({ student, onChange, nameLabel = 'Full name', includeCourse = false }) {
  const fields = [
    [ 'name', nameLabel ],
    [ 'registration', 'Registration number' ],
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
