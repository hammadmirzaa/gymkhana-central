-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE [dbo].[sp_getMemberLedgerRecord] 
	@meberId nvarchar(200),
@from date,
@to date
AS
BEGIN
	-- SET NOCOUNT ON added to prevent extra result sets from
	-- interfering with SELECT statements.
	SET NOCOUNT ON;

    -- Add the parameters for the stored procedure here
 SELECT     dbo.tblBillingMains.billingDate AS cdate, dbo.tblFacilitySegmentMasters.FacilityName AS Remarks, CAST(dbo.tblBillingDetails.amount AS INT) AS Dr, CAST(0 AS INT) AS Cr
		FROM  dbo.tblBillingDetails INNER JOIN
		dbo.tblBillingMains ON dbo.tblBillingDetails.billingId = dbo.tblBillingMains.id INNER JOIN
		dbo.tblFacilitySegmentMasters ON dbo.tblBillingDetails.facilityId = dbo.tblFacilitySegmentMasters.FacilityCode		
WHERE  (dbo.tblBillingMains.billingDate between @from and @to) AND (dbo.tblBillingMains.memberId = @meberId)

--union all 
--SELECT  CDate AS Cdate, hotel.dbo.restaurant.Name + ' ' + TableNo  + ' Food Bill No.' + BillID  AS Remarks,CAST(GTotal AS INT) as Dr, CAST(0 AS INT) AS Cr
--FROM  hotel.dbo.BillMain
--INNER JOIN  hotel.dbo.restaurant ON hotel.dbo.BillMain.ResID = hotel.dbo.restaurant.ResId
-- WHERE (cdate between @from and @to) AND (CustomerId = @meberId)  AND rtype <> 'Cash'
union all 
SELECT        dbo.payments.PDate AS Cdate, 'Payment Recieved  ' + isnull(dbo.payments.remarks,'') + ' ' + dbo.banks.bank_name AS Remarks, CAST(0 AS INT) AS Dr, CAST(dbo.payments.payment_amount AS INT) AS Cr
FROM            dbo.payments INNER JOIN
                         dbo.banks ON dbo.payments.gl_code = dbo.banks.id
WHERE (payment_date between @from and @to) AND (memberId = @meberId) order by cdate
END
