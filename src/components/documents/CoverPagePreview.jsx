import React from 'react';

export default function CoverPagePreview({ details, groupStudents }) {
  return (
<div className="document-preview-area">
          <div className="preview-toolbar">
            <span>PAGE 1 · A4 COVER PAGE PREVIEW</span>
            <span className="cover-preview-note">Only the official cover page is editable. Attach your completed assignment separately in the print order.</span>
          </div>
          <div className="a4-page cover-page">
            <div className="cover-inner">
              <h3>THE UNIVERSITY OF DODOMA</h3>
              <img className="udom-cover-logo" src="https://journals.udom.ac.tz/public/site/logo_udom.png" alt="Official University of Dodoma emblem" />
              <h4>{details.college}</h4>
              <h4>{details.department}</h4>
              <p><strong>PROGRAMME NAME:</strong> {details.programme}.</p>
              <p><strong>COURSE NAME:</strong> {details.course || '________________________________'}</p>
              <p><strong>COURSE INSTRUCTOR:</strong> {details.instructor || '________________________________'}</p>
              <p><strong>COURSE CODE:</strong> {details.code || '____________'}</p>
              <p><strong>NATURE OF WORK:</strong> {details.nature}</p>
              <table className="cover-student-table">
                <thead><tr><th>NO</th><th>NAME</th><th>REGISTRATION NO</th><th>COURSE</th><th>G</th><th>SIGN</th></tr></thead>
                <tbody>{(details.nature === 'GROUP ASSIGNMENT' ? groupStudents : [{ name: details.name, registration: details.registration, course: details.courseShort, gender: details.gender, signature: details.signature }]).map((student,index) => <tr key={index}><td>{index + 1}</td><td>{student.name || ' '}</td><td>{student.registration || ' '}</td><td>{student.course || ' '}</td><td>{student.gender || ' '}</td><td>{student.signature || ' '}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        </div>
  );
}
