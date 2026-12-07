CREATE PROCEDURE [dbo].[sp_Dashboard]
   AS
BEGIN
    -- SET NOCOUNT ON added to prevent extra result sets from interfering with SELECT statements.
    SET NOCOUNT ON;

    -- Declare a variable to store the current date
    DECLARE @CurrentDate DATE;

    -- Get the current date
    SET @CurrentDate = GETDATE();

    -- Create a temporary table to store the results
    CREATE TABLE #Results (
        Cafe_9_Sale INT,
        Fine_Dine_Sale INT,
        Member_Attendance INT,
        Member_Guest INT,
        Guest_Attendance INT,
        Total_Staff INT,
        App_Download INT,
        Room_Occupancy INT,
        Total_Member INT,
        New_Member INT,
        Recovery INT,
        Receivable INT,
        Complaints INT,
        Stock INT,
        Purchase INT,
        Issuance INT
    );

    -- Insert all the values into a single row of the temporary table
    INSERT INTO #Results (
        Cafe_9_Sale,
        Fine_Dine_Sale,
        Member_Attendance,
        Member_Guest,
        Guest_Attendance,
        Total_Staff,
        App_Download,
        Room_Occupancy,
        Total_Member,
        New_Member,
        Recovery,
        Receivable,
        Complaints,
        Stock,
        Purchase,
        Issuance
    )
    SELECT
        SUM(CASE WHEN hbm.CDate = @CurrentDate AND ResID = 1 THEN GTotal ELSE 0 END),
        SUM(CASE WHEN hbm.CDate = @CurrentDate AND ResID = 2 THEN GTotal ELSE 0 END),
        SUM(CASE WHEN rec.created_at = @CurrentDate THEN 1 ELSE 0 END),
        SUM(CASE WHEN rec.created_at = @CurrentDate THEN No_of_Guest ELSE 0 END),
        SUM(CASE WHEN billingDate = @CurrentDate THEN 1 ELSE 0 END),
        SUM(CASE WHEN PIDStatus = 0 THEN 1 ELSE 0 END),
        SUM(CASE WHEN Deviceid IS NOT NULL THEN 1 ELSE 0 END),
        SUM(CASE WHEN hroom.Status = 'Occupied' THEN 1 ELSE 0 END),
        COUNT(tblmember.id),
        COUNT(CASE WHEN JoiningDate = @CurrentDate THEN 1 ELSE NULL END),
        SUM(CASE WHEN payment_date = @CurrentDate THEN payment_amount ELSE 0 END),
        SUM(CASE WHEN billingDate = @CurrentDate THEN tblm.balance ELSE 0 END),
        SUM(CASE WHEN hd.Status = 0 THEN 1 ELSE 0 END),
        SUM(i.pprice * sf.Bal),
        SUM(CASE WHEN pm.cDate = @CurrentDate THEN total_amount ELSE 0 END),
        SUM(CASE WHEN TDate = @CurrentDate THEN sm.Amount ELSE 0 END)
    FROM
        hotel.dbo.BillMain as hbm,
        receptions as rec,
        tblBillingMains as tblm,
        CompAccounts.dbo.Emplist as comEmplist,
        tblMembers as tblmember,
        Hotel.dbo.Room as hroom,
        payments as pay,
        HelpDesk as hd,
		GeneralStore.dbo.PurMain pm,
		GeneralStore.dbo.SalMain sm,
        GeneralStore.dbo.vwStockFinal1 sf
    JOIN
        GeneralStore.dbo.Item i ON i.itemcode = sf.itemCode;

    -- Epool Chart Query
    SELECT dbo.EPoolMain.EventName, dbo.EPoolDetail.OptionName, COUNT(dbo.MemberEPool.EPoolDId) AS Expr1
    FROM dbo.EPoolDetail
    INNER JOIN dbo.EPoolMain ON dbo.EPoolDetail.Epoolid = dbo.EPoolMain.id
    INNER JOIN dbo.MemberEPool ON dbo.EPoolDetail.Id = dbo.MemberEPool.EPoolDId
    WHERE dbo.EPoolMain.Status = 1
    GROUP BY dbo.EPoolMain.EventName, dbo.EPoolDetail.OptionName;

	-- Select the results from the temporary table
    SELECT * FROM #Results;

    -- Drop the temporary table
    DROP TABLE #Results;
END
