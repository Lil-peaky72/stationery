import React, { useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { FileText, Printer, RotateCcw } from 'lucide-react';
import './document-studio.css';
import { DEFAULT_COVER_DETAILS, MAX_GROUP_STUDENTS, MIN_GROUP_STUDENTS, clampGroupStudentCount, createDefaultGroupStudent, createDefaultGroupStudents, splitGroupStudentsForCover } from './config/document.js';

export default function DocumentStudio({ onUseCover = () => {} }) {
  const [details, setDetails] = useState(() => ({ ...DEFAULT_COVER_DETAILS }));
  const [groupStudents, setGroupStudents] = useState(() => createDefaultGroupStudents());

  const update = (key, value) => { onUseCover(null); setDetails(current => ({ ...current, [key]: value })); };
  const updateStudent = (index, key, value) => { onUseCover(null); setGroupStudents(current => current.map((student, i) => i === index ? { ...student, [key]: value } : student)); };
  const changeNature = value => { onUseCover(null); update('nature', value); if (value === 'GROUP ASSIGNMENT' && groupStudents.length < MIN_GROUP_STUDENTS) setGroupStudents(createDefaultGroupStudents(MIN_GROUP_STUDENTS, details.courseShort)); };
  const changeStudentCount = value => { onUseCover(null); const count = clampGroupStudentCount(value); setGroupStudents(current => Array.from({ length: count }, (_, i) => current[i] || createDefaultGroupStudent(details.courseShort))); };
  const reset = () => { onUseCover(null); setDetails({ ...DEFAULT_COVER_DETAILS }); setGroupStudents(createDefaultGroupStudents()); };

  async function generateCoverPdf() {
    try {
      const pdf = await PDFDocument.create();
      const page = pdf.addPage([595.28, 841.89]);
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const ink = rgb(0.10, 0.16, 0.25);
      const center = (text, y, size = 12, font = regular) => {
        const width = font.widthOfTextAtSize(text, size);
        page.drawText(text, { x: (595.28 - width) / 2, y, size, font, color: ink });
      };
      center('THE UNIVERSITY OF DODOMA', 790, 18, bold);
      center('OFFICIAL STUDENT ASSIGNMENT COVER PAGE', 765, 10, regular);
      page.drawLine({ start: { x: 55, y: 748 }, end: { x: 540, y: 748 }, thickness: 1, color: ink });
      try {
        const logoResponse = await fetch('https://journals.udom.ac.tz/public/site/logo_udom.png');
        if (logoResponse.ok) {
          const logo = await pdf.embedPng(await logoResponse.arrayBuffer());
          page.drawImage(logo, { x: 247, y: 638, width: 100, height: 100 });
        }
      } catch (logoError) {
        console.warn('UDOM logo could not be embedded in the generated PDF', logoError);
      }
      let y = 610;
      const line = (label, value) => {
        page.drawText(label, { x: 65, y, size: 10, font: bold, color: ink });
        page.drawText(String(value || '____________________________').slice(0, 75), { x: 205, y, size: 10, font: regular, color: ink });
        y -= 31;
      };
      line('COLLEGE', details.college);
      line('DEPARTMENT', details.department);
      line('PROGRAMME NAME', details.programme);
      line('COURSE NAME', details.course);
      line('COURSE INSTRUCTOR', details.instructor);
      line('COURSE CODE', details.code);
      line('NATURE OF WORK', details.nature);
      y -= 10;
      center('STUDENT INFORMATION', y, 11, bold);
      y -= 28;
      const students = details.nature === 'GROUP ASSIGNMENT' ? groupStudents : [{ name: details.name, registration: details.registration, course: details.courseShort, gender: details.gender, signature: details.signature }];
      const headers = ['NO', 'NAME', 'REGISTRATION NO', 'COURSE', 'G', 'SIGN'];
      const widths = [30, 125, 125, 75, 35, 65];
      const { firstPage: firstPageStudents, continuation: continuationStudents } = splitGroupStudentsForCover(students);
      const drawTableHeader = (targetPage, tableY) => {
        let tableX = 55;
        headers.forEach((head, i) => {
          targetPage.drawText(head, { x: tableX, y: tableY, size: 7, font: bold, color: ink });
          tableX += widths[i];
        });
      };
      const drawStudentRows = (targetPage, rows, startY, rowGap, firstIndex = 0) => {
        let rowY = startY;
        rows.forEach((student, index) => {
          const values = [String(firstIndex + index + 1), student.name, student.registration, student.course, student.gender, student.signature];
          let rowX = 55;
          values.forEach((value, i) => {
            targetPage.drawText(String(value || '').slice(0, i === 1 ? 22 : 18), { x: rowX, y: rowY, size: 7, font: regular, color: ink });
            rowX += widths[i];
          });
          targetPage.drawLine({ start: { x: 55, y: rowY - 5 }, end: { x: 540, y: rowY - 5 }, thickness: 0.35, color: rgb(0.75, 0.78, 0.82) });
          rowY -= rowGap;
        });
      };

      drawTableHeader(page, y);
      y -= 20;
      drawStudentRows(page, firstPageStudents, y, 24);
      center('UNIVERSITY OF DODOMA', 55, 8, bold);

      // Group sizes up to 50 are supported. Keep the official cover readable and continue
      // the remaining names on a separate A4 roster page rather than clipping them off.
      if (continuationStudents.length) {
        const continuationPage = pdf.addPage([595.28, 841.89]);
        const centerOnPage = (targetPage, text, textY, size, font) => {
          const width = font.widthOfTextAtSize(text, size);
          targetPage.drawText(text, { x: (595.28 - width) / 2, y: textY, size, font, color: ink });
        };
        centerOnPage(continuationPage, 'THE UNIVERSITY OF DODOMA', 790, 15, bold);
        centerOnPage(continuationPage, 'GROUP ASSIGNMENT - STUDENT INFORMATION (CONTINUED)', 766, 10, regular);
        continuationPage.drawLine({ start: { x: 55, y: 748 }, end: { x: 540, y: 748 }, thickness: 1, color: ink });
        drawTableHeader(continuationPage, 725);
        drawStudentRows(continuationPage, continuationStudents, 705, 16, firstPageStudents.length);
        centerOnPage(continuationPage, 'UNIVERSITY OF DODOMA', 45, 8, bold);
      }
      const file = new File([await pdf.save()], 'udom-assignment-cover.pdf', { type: 'application/pdf' });
      onUseCover(file);
    } catch (error) {
      console.error('Could not generate cover PDF', error);
      window.alert('Could not generate the cover page. Please try again.');
    }
  }

  return (
    <section className="document-studio section-wrap" id="document-studio">
      <div className="document-studio-heading">
        <div>
          <div className="eyebrow">STUDENT DOCUMENT WORKSPACE</div>
          <h2>Create your assignment. <em>Print it perfectly.</em></h2>
          <p>Complete and preview the official UDOM cover page on A4 paper. Upload your assignment separately when placing a print order.</p>
        </div>
        <div className="document-actions">
          <button className="button button-light" onClick={reset}><RotateCcw size={16}/> Reset</button>
          <button className="button button-light" onClick={generateCoverPdf}><FileText size={16}/> Use cover for print order</button><button className="button button-primary" onClick={() => window.print()}><Printer size={16}/> Print / Save cover PDF</button>
        </div>
      </div>

      <div className="document-workspace">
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
      </div>
    </section>
  );
}
