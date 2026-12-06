import React from 'react';
import { FileText } from 'lucide-react';
import { MAX_GROUP_STUDENTS, MIN_GROUP_STUDENTS } from '../../config/document.js';

export default function DocumentDetailsForm({ details, groupStudents, update, updateStudent, changeNature, changeStudentCount }) {
  return (
<aside className="document-controls">
          <h3><FileText size={17}/> Cover page details</h3>
          <p className="document-help">The cover layout is fixed. Only these information fields can be changed.</p>
          {[
            ['programme','Programme name'],['course','Course name'],['instructor','Course instructor'],['code','Course code']
          ].map(([key,label]) => <label className="document-field" key={key}>{label}<input value={details[key]} onChange={e => update(key,e.target.value)} placeholder={label}/></label>)}
          <label className="document-field">Nature of work<select value={details.nature} onChange={e => changeNature(e.target.value)}><option>INDIVIDUAL ASSIGNMENT</option><option>GROUP ASSIGNMENT</option><option>FIELD REPORT</option><option>RESEARCH REPORT</option><option>COURSEWORK</option></select></label>
          {details.nature === 'GROUP ASSIGNMENT' ? <>
            <label className="document-field">Number of group members<input type="number" min={MIN_GROUP_STUDENTS} max={MAX_GROUP_STUDENTS} value={groupStudents.length} onChange={e => changeStudentCount(e.target.value)}/></label>
            <p className="document-help">Increase the number to add more students. Longer group lists continue on an additional page in the generated PDF.</p>
            {groupStudents.map((student,index) => <div className="group-student-editor" key={index}>
              <strong>Student {index + 1}</strong>
              { [['name','Full name'],['registration','Registration number'],['course','Course short name'],['gender','Gender'],['signature','Signature / initials']].map(([key,label]) => <label className="document-field" key={key}>{label}<input value={student[key]} onChange={e => updateStudent(index,key,e.target.value)} placeholder={label}/></label>)}
            </div>)}
          </> : <>
            { [['name','Student full name'],['registration','Registration number'],['gender','Gender'],['signature','Signature / initials']].map(([key,label]) => <label className="document-field" key={key}>{label}<input value={details[key]} onChange={e => update(key,e.target.value)} placeholder={label}/></label>)}
            <label className="document-field">Course / programme short name<input value={details.courseShort} onChange={e => update('courseShort',e.target.value)}/></label>
          </>}
          <div className="document-tip">Your details update on the cover preview immediately. The programme name and student details are editable. The generated print cover uses the editable details above. Check the PDF before submitting.</div>
        </aside>
  );
}
