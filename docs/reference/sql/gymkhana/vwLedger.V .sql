CREATE VIEW dbo.vwLedger
AS

SELECT        memberid, CAST(dbo.tblInvoiceDetails.amount AS INT) AS Dr, CAST(0 AS INT) AS Cr
FROM            dbo.tblInvoiceDetails INNER JOIN
                         dbo.tblInvoiceMasters ON dbo.tblInvoiceDetails.InvoiceId = dbo.tblInvoiceMasters.id INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblInvoiceDetails.FacilityCode = dbo.tblFacilitySegmentMasters.FacilityCode
WHERE        (dbo.tblInvoiceMasters.InvoiceDate <= '31/aug/2026')
UNION ALL
SELECT        tblBillingMains.memberid, CAST(dbo.tblBillingDetails.amount AS INT) AS Dr, CAST(0 AS INT) AS Cr
FROM            dbo.tblBillingDetails INNER JOIN
                         dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode
WHERE        dbo.tblBillingDetails.facilityId = '02001' AND (dbo.tblBillingMains.billingDate <= '31/aug/2026')
UNION ALL
SELECT        tblBillingMains.memberid, CAST(dbo.tblBillingDetails.amount AS INT) AS Dr, CAST(0 AS INT) AS Cr
FROM            dbo.tblBillingDetails INNER JOIN
                         dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode
WHERE        dbo.tblBillingMains.isbill = 0 AND (dbo.tblBillingMains.billingDate <= '31/aug/2026')
UNION ALL
SELECT        tblBillingMains.memberid, CAST(dbo.tblBillingDetails.amount AS INT) AS Dr, CAST(0 AS INT) AS Cr
FROM            dbo.tblBillingDetails INNER JOIN
                         dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode
WHERE        dbo.tblBillingDetails.facilityId = '20001' AND (dbo.tblBillingMains.billingDate <= '31/aug/2026')
UNION ALL
SELECT        memberid, CAST(0 AS INT) AS Dr, CAST(dbo.tblCreditNoteDetails.amount AS INT) AS Cr
FROM            dbo.tblCreditNoteDetails INNER JOIN
                         dbo.tblCreditNoteMasters ON dbo.tblCreditNoteDetails.InvoiceId = dbo.tblCreditNoteMasters.id INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblCreditNoteDetails.FacilityCode = dbo.tblFacilitySegmentMasters.FacilityCode
WHERE        (dbo.tblCreditNoteMasters.InvoiceDate <= '31/aug/2026')
UNION ALL
SELECT        memberid, CAST(0 AS INT) AS Dr, CAST(payment_amount AS INT) AS Cr
FROM            payments
WHERE        (payment_date <= '07/sep/2026')
