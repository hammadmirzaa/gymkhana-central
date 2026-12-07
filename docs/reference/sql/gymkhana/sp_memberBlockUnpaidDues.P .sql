
CREATE PROCEDURE [dbo].[sp_memberBlockUnpaidDues]
    @MonthsThreshold INT = 3
AS
BEGIN
    SET NOCOUNT ON;

    -- Calculate cutoff date (e.g., 3 months ago from today)
    DECLARE @CutoffDate DATE = DATEADD(MONTH, -@MonthsThreshold, CAST(GETDATE() AS DATE));

    ------------------------------------------------------------------
    -- Block active members who have unpaid billing mains older than
    -- @MonthsThreshold months.
    -- A bill is considered "unpaid" when IsPaid = 0 AND Balance > 0.
    ------------------------------------------------------------------
    UPDATE m
    SET m.MemberShipStatus = 5,
	m.updated_at = GETDATE()
    FROM dbo.tblMembers m
    WHERE m.MemberShipStatus = 1
      AND m.StopBillGeneration = 0
      AND EXISTS (
            SELECT 1
            FROM dbo.tblBillingMains b
            WHERE LTRIM(RTRIM(b.memberId)) = LTRIM(RTRIM(m.MemberId))
              AND b.IsPaid = 0
              AND ISNULL(b.Balance, 0) > 0
              AND b.billingDate <= @CutoffDate
      );

    DECLARE @BillingBlocked INT = @@ROWCOUNT;

    ------------------------------------------------------------------
    -- Also check hotel bills (unpaid, older than threshold)
    ------------------------------------------------------------------
    UPDATE m
    SET m.MemberShipStatus = 5,
	m.updated_at = GETDATE()
    FROM dbo.tblMembers m
    WHERE m.MemberShipStatus = 1
      AND m.StopBillGeneration = 0
      AND EXISTS (
            SELECT 1
            FROM hotel.dbo.BillMain hb
            WHERE LTRIM(RTRIM(hb.CustomerId)) = LTRIM(RTRIM(m.MemberId))
              AND ISNULL(hb.Pstatus, 0) = 0
              AND ISNULL(hb.GTotal, 0) > 0
              AND CAST(hb.CDate AS DATE) <= @CutoffDate
      );

    DECLARE @HotelBlocked INT = @@ROWCOUNT;

    ------------------------------------------------------------------
    -- Return summary
    ------------------------------------------------------------------
    SELECT
        @BillingBlocked AS BillingMembersBlocked,
        @HotelBlocked   AS HotelMembersBlocked,
        (@BillingBlocked + @HotelBlocked) AS TotalBlocked;
END
