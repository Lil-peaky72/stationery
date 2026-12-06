import React, { useState } from 'react';
import './document-studio.css';
import DocumentStudioHeader from './components/documents/DocumentStudioHeader.jsx';
import DocumentDetailsForm from './components/documents/DocumentDetailsForm.jsx';
import CoverPagePreview from './components/documents/CoverPagePreview.jsx';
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
      const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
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
      <DocumentStudioHeader onReset={reset} onGenerate={generateCoverPdf} />

      <div className="document-workspace">
        <DocumentDetailsForm details={details} groupStudents={groupStudents} update={update} updateStudent={updateStudent} changeNature={changeNature} changeStudentCount={changeStudentCount} />
        <CoverPagePreview details={details} groupStudents={groupStudents} />
      </div>
    </section>
  );
}
