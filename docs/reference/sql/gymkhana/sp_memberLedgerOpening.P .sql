-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE [dbo].[sp_memberLedgerOpening] 
	@meberId nvarchar(200),
@from date,
@to date
AS
BEGIN
	-- SET NOCOUNT ON added to prevent extra result sets from
	-- interfering with SELECT statements.
	SET NOCOUNT ON;

    -- Insert statements for procedure here
	 SELECT          
	    isnull(CAST(sum(dbo.tblInvoiceDetails.amount) AS INT),0) AS Dr, 
		isnull(CAST(0.0 AS INT),0)  AS Cr
		FROM  dbo.tblInvoiceDetails INNER JOIN
		dbo.tblInvoiceMasters ON dbo.tblInvoiceDetails.InvoiceId = dbo.tblInvoiceMasters.id INNER JOIN
		dbo.tblFacilitySegmentMasters ON dbo.tblInvoiceDetails.FacilityCode = dbo.tblFacilitySegmentMasters.FacilityCode		
WHERE (dbo.tblInvoiceMasters.InvoiceDate < @from ) AND (dbo.tblInvoiceMasters.memberId = @meberId)
union all
 SELECT     isnull(CAST(sum(dbo.tblBillingDetails.amount) AS INT),0) AS Dr,
            isnull(CAST(0.0 AS INT),0) AS Cr
		FROM  dbo.tblBillingDetails INNER JOIN
		dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
		dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode		
WHERE dbo.tblBillingDetails.facilityId='02001' and (dbo.tblBillingMains.billingDate < @from ) AND (dbo.tblBillingMains.memberId = @meberId)
union all
 SELECT     isnull(CAST(sum(dbo.tblBillingDetails.amount) AS INT),0)  AS Dr,
            isnull(CAST(0.0 AS INT),0)  AS Cr
		FROM  dbo.tblBillingDetails INNER JOIN
		dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
		dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode		
WHERE dbo.tblBillingDetails.facilityId='20001' and (dbo.tblBillingMains.billingDate < @from ) AND (dbo.tblBillingMains.memberId = @meberId)
union all

 SELECT      isnull(CAST(sum(dbo.tblBillingDetails.amount) AS INT),0)  AS Dr, 
             isnull(CAST(0.0 AS INT),0)  AS Cr
		FROM  dbo.tblBillingDetails INNER JOIN
		dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
		dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode		
WHERE  dbo.tblBillingMains.isbill=0  and (dbo.tblBillingMains.billingDate < @from ) AND (dbo.tblBillingMains.memberId = @meberId)

union all 
 SELECT    isnull(CAST(0.0 AS INT),0)  as Dr, 
           isnull(CAST(sum(dbo.tblCreditNoteDetails.amount) AS INT),0)   AS Cr
		FROM  dbo.tblCreditNoteDetails INNER JOIN
		dbo.tblCreditNoteMasters ON dbo.tblCreditNoteDetails.InvoiceId = dbo.tblCreditNoteMasters.id INNER JOIN
		dbo.tblFacilitySegmentMasters ON dbo.tblCreditNoteDetails.FacilityCode = dbo.tblFacilitySegmentMasters.FacilityCode		
WHERE (dbo.tblCreditNoteMasters.InvoiceDate < @from ) AND (dbo.tblCreditNoteMasters.memberId = @meberId)

union all 
SELECT  isnull( CAST(sum(GTotal) AS INT),0)  as Dr, 
         isnull(CAST(0.0 AS INT),0)  AS Cr
FROM  hotel.dbo.BillMain
INNER JOIN hotel.dbo.restaurant ON hotel.dbo.BillMain.ResID = hotel.dbo.restaurant.ResId
 WHERE (cdate < @from ) AND (CustomerId = @meberId) AND rtype <> 'Cash'
union all 
SELECT  
       isnull(CAST(0 AS INT),0)  as Dr, 
	   isnull( CAST(sum(payment_amount)AS INT),0)  AS Cr
FROM  payments WHERE (payment_date < @from ) AND  memberId = @meberId

END
