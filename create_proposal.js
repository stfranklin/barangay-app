const { Document, Packer, Paragraph, TextRun, HeadingLevel, PageOrientation, WidthType } = require('docx');
const fs = require('fs');

const doc = new Document({
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 } } },
    children: [
      new Paragraph({ text: "Barangay Services Mobile Application", heading: HeadingLevel.TITLE }),
      new Paragraph({ text: "Project Proposal", heading: HeadingLevel.HEADING_1 }),
      new Paragraph({ text: "1. Overview", heading: HeadingLevel.HEADING_2 }),
      new Paragraph({ text: "This application aims to digitize Barangay services for residents, including clinic appointment booking, court scheduling, and document requests." }),
      new Paragraph({ text: "2. Key Features", heading: HeadingLevel.HEADING_2 }),
      new Paragraph({ text: "- Resident Authentication & Profile Management" }),
      new Paragraph({ text: "- Document Request System with Status Tracking" }),
      new Paragraph({ text: "- Clinic Appointment Booking" }),
      new Paragraph({ text: "- Court Booking with Schedule Blockout Support" }),
      new Paragraph({ text: "- Analytics Dashboard for Administrators" }),
      new Paragraph({ text: "- Integrated Calendar Support for Appointments" }),
    ],
  }],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync("Barangay_App_Proposal.docx", buffer);
  console.log("Proposal created.");
});
