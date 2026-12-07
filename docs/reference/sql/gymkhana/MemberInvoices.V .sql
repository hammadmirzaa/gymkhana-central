CREATE VIEW dbo.MemberInvoices
AS
SELECT        TOP (100) PERCENT dbo.tblInvoiceMasters.MemberId, dbo.tblFacilitySegmentMasters.FacilityDescription, dbo.tblInvoiceDetails.Amount
FROM            dbo.tblInvoiceDetails INNER JOIN
                         dbo.tblInvoiceMasters ON dbo.tblInvoiceDetails.InvoiceId = dbo.tblInvoiceMasters.id INNER JOIN
                         dbo.tblFacilitySegmentMasters ON dbo.tblInvoiceDetails.FacilityCode = dbo.tblFacilitySegmentMasters.FacilityCode
WHERE        (MONTH(dbo.tblInvoiceMasters.InvoiceDate) = 2) AND (YEAR(dbo.tblInvoiceMasters.InvoiceDate) = 2023)
ORDER BY dbo.tblInvoiceMasters.MemberId
