-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE Dashboard_Receivable 
AS
BEGIN
    DECLARE @Balance INT
    DECLARE @FoodBill INT
    DECLARE @RoomBill INT

    SELECT @Balance = SUM(totalBill - payment)
    FROM tblBillingMains
    WHERE billingMonth = 8 AND billingYear = 2023 -- bill Month should be -1 form current month

    SELECT @FoodBill = SUM(GTotal)
    FROM Hotel.dbo.BillMain
    WHERE MONTH(cdate) = 9 AND YEAR(cdate) = 2023 AND CustomerType = 'Member'

    SELECT @RoomBill = SUM(id.amount)
    FROM tblInvoiceDetails id
    JOIN tblInvoiceMasters im ON im.id = id.InvoiceId
    WHERE id.FacilityCode = '21001' AND MONTH(im.InvoiceDate) = 9 AND YEAR(im.InvoiceDate) = 2023

    -- Return the results as a single-row result set
    SELECT @Balance AS Balance, @FoodBill AS FoodBill, @RoomBill AS RoomBill

END
